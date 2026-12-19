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
  /canva|photoshop|photopea|picsart|gimp|figma|snapseed|capcut|lightroom|pixelmator|affinity/i;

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
    const already = mergedHits.some(
      (h) => h.snippet.toLowerCase() === exifSoftware.toLowerCase()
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
      detail: "JPEG APP13 Photoshop 8BIM segment",
    });
  }

  if (exif.hasDateDiscrepancy && exif.createDate && exif.modifyDate) {
    findings.push({
      id: "meta-date-gap",
      severity: "medium",
      code: "DATE_MODIFIED",
      detail: `Modified after creation (${exif.modifyDate.slice(0, 19)})`,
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

  if (binary.format === "PNG") {
    findings.push({
      id: "meta-png-ela-note",
      severity: "info",
      code: "PNG_ELA_CAVEAT",
      detail: "Lossless PNG — rely on Cover-Up X-Ray & chunks",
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
