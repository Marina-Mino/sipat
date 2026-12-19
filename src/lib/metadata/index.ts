import {
  walkImageBinary,
  type BinaryWalkResult,
  type EditorSignatureHit,
} from "./binaryWalker";
import { parseExifMetadata, type ParsedExifSummary } from "./exifReader";
import type { Severity } from "../forensics/types";

export interface MetadataFinding {
  id: string;
  severity: Severity;
  code:
    | "EDITOR_SIGNATURE"
    | "PHOTOSHOP_MARKER"
    | "DATE_MODIFIED"
    | "EXTENSION_MISMATCH"
    | "PNG_ELA_CAVEAT"
    | "LOW_QUALITY_JPEG"
    | "CLEAN_METADATA";
  detail: string;
}

export interface MetadataReport {
  binary: BinaryWalkResult;
  exif: ParsedExifSummary;
  findings: MetadataFinding[];
  primarySoftwareLabel: string | null;
  hasSuspiciousSignal: boolean;
}

const EDITOR_TAG_RE =
  /canva|adobe\s+photoshop|photoshop\s+(?:cc|cs\d?|20\d\d|elements|express)|adobe\s+illustrator|photopea|picsart|pixellab|ibis\s*paint|phonto|pixlr|inshot|meitu|bazaart|remini|gimp|figma|snapseed|capcut|lightroom|pixelmator|procreate|krita|paint\.net|affinity|coreldraw/i;

export async function inspectImageMetadata(
  buffer: ArrayBuffer,
  fileName = ""
): Promise<MetadataReport> {
  const binary = walkImageBinary(buffer, fileName);
  const exif = await parseExifMetadata(buffer);

  const findings: MetadataFinding[] = [];
  const mergedHits: EditorSignatureHit[] = [...binary.editorHits];

  const exifSoftware = exif.software ?? exif.creatorTool;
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

  const primarySoftwareLabel =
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
    },
    exif,
    findings,
    primarySoftwareLabel,
    hasSuspiciousSignal,
  };
}
