import {
  walkImageBinary,
  type BinaryWalkResult,
  type EditorSignatureHit,
} from "./binaryWalker";
import {
  scanTextForAiProvenance,
  type AiOriginKind,
  type AiProvenanceHit,
} from "./c2paScanner";
import { parseExifMetadata, type ParsedExifSummary } from "./exifReader";
import type { Severity } from "../forensics/types";

export type { AiOriginKind, AiProvenanceHit };

export interface MetadataFinding {
  id: string;
  severity: Severity;
  code:
    | "AI_GENERATED_PROVENANCE"
    | "AI_EDITED_PROVENANCE"
    | "C2PA_CAMERA_SIGNED"
    | "EDITOR_SIGNATURE"
    | "PHOTOSHOP_MARKER"
    | "DATE_MODIFIED"
    | "EXTENSION_MISMATCH"
    | "SYNTHETIC_EXPORT_DPI"
    | "PNG_ELA_CAVEAT"
    | "LOW_QUALITY_JPEG"
    | "CLEAN_METADATA";
  detail: string;
}

export interface MetadataReport {
  binary: BinaryWalkResult;
  exif: ParsedExifSummary;
  findings: MetadataFinding[];
  aiProvenance: AiProvenanceHit | null;
  primarySoftwareLabel: string | null;
  hasSuspiciousSignal: boolean;
}

const EDITOR_TAG_RE =
  /canva|adobe\s+photoshop|photoshop\s+(?:cc|cs\d?|20\d\d|elements|express)|adobe\s+illustrator|photopea|picsart|pixellab|ibis\s*paint|phonto|pixlr|inshot|meitu|bazaart|remini|gimp|figma|snapseed|capcut|lightroom|pixelmator|procreate|krita|paint\.net|affinity|coreldraw/i;

function pickPrimaryAiHit(hits: AiProvenanceHit[]): AiProvenanceHit | null {
  if (hits.length === 0) return null;
  const rank = (o: AiOriginKind) =>
    o === "ai-generated"
      ? 4
      : o === "ai-edited"
        ? 3
        : o === "camera-signed"
          ? 2
          : 1;
  return [...hits].sort((a, b) => {
    const diff = rank(b.origin) - rank(a.origin);
    if (diff !== 0) return diff;
    return Number(b.hasC2paManifest) - Number(a.hasC2paManifest);
  })[0];
}

export async function inspectImageMetadata(
  buffer: ArrayBuffer,
  fileName = ""
): Promise<MetadataReport> {
  const binary = walkImageBinary(buffer, fileName);
  const exif = await parseExifMetadata(buffer);

  const findings: MetadataFinding[] = [];
  const mergedHits: EditorSignatureHit[] = [...binary.editorHits];
  const mergedAiHits: AiProvenanceHit[] = [...binary.aiProvenanceHits];

  const pushUniqueAi = (hit: AiProvenanceHit | null) => {
    if (!hit) return;
    const dup = mergedAiHits.some(
      (h) =>
        h.origin === hit.origin &&
        (h.generator.toLowerCase() === hit.generator.toLowerCase() ||
          h.hasC2paManifest)
    );
    if (!dup) mergedAiHits.push(hit);
  };

  // Scan parsed EXIF/XMP fields for AI disclosures (DigitalSourceType, Credit, UserComment)
  if (exif.digitalSourceType) {
    pushUniqueAi(
      scanTextForAiProvenance(
        "DigitalSourceType",
        `${exif.digitalSourceType} ${exif.credit ?? ""} ${exif.software ?? ""}`,
        "XMP DigitalSourceType"
      )
    );
  }
  if (exif.credit) {
    pushUniqueAi(
      scanTextForAiProvenance("Credit", exif.credit, "EXIF/XMP Credit")
    );
  }
  if (exif.userComment) {
    pushUniqueAi(
      scanTextForAiProvenance("UserComment", exif.userComment, "EXIF UserComment")
    );
  }
  if (exif.imageDescription) {
    pushUniqueAi(
      scanTextForAiProvenance("Description", exif.imageDescription, "EXIF Description")
    );
  }

  const exifSoftware = exif.software ?? exif.creatorTool;
  if (exifSoftware) {
    pushUniqueAi(
      scanTextForAiProvenance("Software", exifSoftware, "EXIF/XMP Software")
    );
  }

  if (exifSoftware && EDITOR_TAG_RE.test(exifSoftware)) {
    const lowerSoft = exifSoftware.toLowerCase();
    const already = mergedHits.some(
      (h) =>
        lowerSoft.includes(h.editor.toLowerCase()) ||
        h.snippet.toLowerCase().includes(lowerSoft) ||
        lowerSoft.includes(h.snippet.toLowerCase())
    );
    if (!already) {
      mergedHits.push({
        editor: exifSoftware,
        source: "EXIF/XMP Software",
        snippet: exifSoftware,
      });
    }
  }

  const aiProvenance = pickPrimaryAiHit(mergedAiHits);
  if (aiProvenance) {
    if (aiProvenance.origin === "ai-generated") {
      findings.push({
        id: "meta-ai-generated",
        severity: "high",
        code: "AI_GENERATED_PROVENANCE",
        detail: `${aiProvenance.generator} (${aiProvenance.source})`,
      });
    } else if (aiProvenance.origin === "ai-edited") {
      findings.push({
        id: "meta-ai-edited",
        severity: "high",
        code: "AI_EDITED_PROVENANCE",
        detail: `${aiProvenance.generator} (${aiProvenance.source})`,
      });
    } else if (aiProvenance.origin === "camera-signed") {
      findings.push({
        id: "meta-c2pa-camera",
        severity: "info",
        code: "C2PA_CAMERA_SIGNED",
        detail: `Camera-signed C2PA Content Credentials (${aiProvenance.source})`,
      });
    }
  }

  for (const hit of mergedHits) {
    findings.push({
      id: `meta-editor-${hit.editor.toLowerCase().replace(/\s+/g, "-")}`,
      severity: "high",
      code: "EDITOR_SIGNATURE",
      detail: `${hit.editor} (${hit.source})`,
    });
  }

  if (binary.hasPhotoshopMarker && mergedHits.length === 0) {
    findings.push({
      id: "meta-photoshop-8bim",
      severity: "high",
      code: "PHOTOSHOP_MARKER",
      detail: "JPEG APP13 Adobe Photoshop marker",
    });
  }

  // Legitimate gallery cropping on iOS/Android updates ModifyDate without tampering;
  // surface it honestly as an info note rather than a standalone manipulation verdict.
  if (exif.hasDateDiscrepancy && exif.createDate && exif.modifyDate) {
    findings.push({
      id: "meta-date-gap",
      severity: "info",
      code: "DATE_MODIFIED",
      detail: `Re-saved or cropped after capture (${exif.modifyDate.slice(0, 19)})`,
    });
  }

  if (binary.extensionMismatch) {
    findings.push({
      id: "meta-ext-mismatch",
      severity: "medium",
      code: "EXTENSION_MISMATCH",
      detail: `File header is ${binary.format} despite filename`,
    });
  }

  // Headless SVG/HTML/template rasterizers (e.g. Cairo/resvg/template generators) frequently write
  // 1000 px/m (25 DPI) in PNG pHYs — never produced by real iOS (72/144/216 DPI) or Android captures.
  if (
    binary.format === "PNG" &&
    binary.pngDpi !== null &&
    binary.pngDpi > 0 &&
    binary.pngDpi < 45
  ) {
    findings.push({
      id: "meta-synthetic-export-dpi",
      severity: "medium",
      code: "SYNTHETIC_EXPORT_DPI",
      detail: `Synthetic raster export header (${binary.pngDpi} DPI in PNG pHYs)`,
    });
  }

  if (binary.format === "PNG" || binary.format === "WEBP") {
    findings.push({
      id: "meta-non-jpeg-ela-note",
      severity: "info",
      code: "PNG_ELA_CAVEAT",
      detail: `${binary.format} container — ELA auto-pins off; rely on Cover-Up & chunks`,
    });
  } else if (
    binary.format === "JPEG" &&
    binary.jpegEstimatedQuality !== null &&
    binary.jpegEstimatedQuality <= 76
  ) {
    findings.push({
      id: "meta-low-q-jpeg-note",
      severity: "info",
      code: "LOW_QUALITY_JPEG",
      detail: `Re-compressed JPEG (~Q${binary.jpegEstimatedQuality}, likely chat/Messenger) — ELA auto-pins off`,
    });
  }

  const isAiFlagged =
    aiProvenance?.origin === "ai-generated" ||
    aiProvenance?.origin === "ai-edited";

  const primarySoftwareLabel =
    (isAiFlagged ? aiProvenance?.generator : null) ??
    mergedHits[0]?.editor ??
    exifSoftware ??
    (binary.jpegEstimatedQuality !== null
      ? `JPEG ~Q${binary.jpegEstimatedQuality}`
      : null);

  const hasSuspiciousSignal = findings.some(
    (f) => f.severity === "high" || f.severity === "medium"
  );

  return {
    binary: {
      ...binary,
      editorHits: mergedHits,
      aiProvenanceHits: mergedAiHits,
    },
    exif,
    findings,
    aiProvenance,
    primarySoftwareLabel,
    hasSuspiciousSignal,
  };
}
