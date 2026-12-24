import {
  inspectC2paManifestBytes,
  reassembleApp11Jumbf,
  scanTextForAiProvenance,
  type AiProvenanceHit,
  type App11Fragment,
} from "./c2paScanner";

export type DetectedFormat = "PNG" | "JPEG" | "WEBP" | "UNKNOWN";

export interface BinarySegment {
  kind: "png-chunk" | "jpeg-marker" | "webp-chunk";
  code: string;
  label: string;
  offset: number;
  length: number;
  preview?: string;
}

export interface TextMetadataEntry {
  source: string;
  key: string;
  value: string;
}

export interface EditorSignatureHit {
  editor: string;
  source: string;
  snippet: string;
}

export interface BinaryWalkResult {
  format: DetectedFormat;
  fileSize: number;
  width: number | null;
  height: number | null;
  extensionMismatch: boolean;
  segments: BinarySegment[];
  textEntries: TextMetadataEntry[];
  editorHits: EditorSignatureHit[];
  aiProvenanceHits: AiProvenanceHit[];
  hasC2paManifest: boolean;
  hasPhotoshopMarker: boolean;
  hasAdobeMarker: boolean;
  jpegEstimatedQuality: number | null;
  pngDpi: number | null;
  aspectNote: {
    ratioText: string;
    matchesMobileScreenshot: boolean;
  } | null;
}

const KNOWN_EDITORS: { name: string; pattern: RegExp }[] = [
  { name: "Canva", pattern: /\bcanva\b/i },
  {
    name: "Adobe Photoshop",
    pattern: /adobe\s+photoshop|photoshop\s+(?:cc|cs\d?|20\d\d|elements|express)/i,
  },
  { name: "Adobe Illustrator", pattern: /adobe\s+illustrator/i },
  { name: "Photopea", pattern: /\bphotopea\b/i },
  { name: "PicsArt", pattern: /\bpicsart\b/i },
  { name: "PixelLab", pattern: /\bpixellab\b|\bimaginstudio\b/i },
  { name: "ibisPaint", pattern: /\bibis\s*paint\b|\bibis\s+inc\b/i },
  { name: "Phonto", pattern: /\bphonto\b/i },
  { name: "Pixlr", pattern: /\bpixlr\b/i },
  { name: "InShot", pattern: /\binshot\b/i },
  { name: "Meitu", pattern: /\bmeitu\b/i },
  { name: "Bazaart", pattern: /\bbazaart\b/i },
  { name: "Remini", pattern: /\bremini\b/i },
  { name: "GIMP", pattern: /\bgimp\b/i },
  { name: "Figma", pattern: /\bfigma\b/i },
  { name: "Snapseed", pattern: /\bsnapseed\b/i },
  { name: "CapCut", pattern: /\bcapcut\b/i },
  { name: "Lightroom", pattern: /\blightroom\b/i },
  { name: "Pixelmator", pattern: /\bpixelmator\b/i },
  { name: "Procreate", pattern: /\bprocreate\b/i },
  { name: "Krita", pattern: /\bkrita\b/i },
  { name: "Paint.NET", pattern: /\bpaint\.net\b/i },
  { name: "Affinity", pattern: /\baffinity\b/i },
  { name: "CorelDRAW", pattern: /\bcoreldraw\b|\bcorel\s+photo/i },
];

const JPEG_MARKER_NAMES: Record<number, string> = {
  0xd8: "SOI (Start of Image)",
  0xe0: "APP0 (JFIF)",
  0xe1: "APP1 (EXIF / XMP)",
  0xe2: "APP2 (ICC Profile)",
  0xeb: "APP11 (C2PA / JUMBF)",
  0xed: "APP13 (IPTC / 8BIM Metadata)",
  0xee: "APP14 (Adobe Transform)",
  0xdb: "DQT (Quantization Table)",
  0xc0: "SOF0 (Baseline DCT)",
  0xc2: "SOF2 (Progressive DCT)",
  0xc4: "DHT (Huffman Table)",
  0xfe: "COM (Comment)",
  0xda: "SOS (Start of Scan)",
  0xd9: "EOI (End of Image)",
};

function decodeAscii(bytes: Uint8Array, start: number, len: number): string {
  const end = Math.min(bytes.length, start + len);
  let out = "";
  for (let i = start; i < end; i++) {
    const b = bytes[i];
    out += b >= 32 && b <= 126 ? String.fromCharCode(b) : " ";
  }
  return out;
}

function decodeTextLoose(bytes: Uint8Array, start: number, len: number): string {
  const slice = bytes.subarray(start, Math.min(bytes.length, start + len));
  try {
    return new TextDecoder("utf-8", { fatal: false }).decode(slice);
  } catch {
    return decodeAscii(bytes, start, len);
  }
}

function scanEditorHits(
  text: string,
  source: string,
  hits: EditorSignatureHit[]
): void {
  const cleaned = text.replace(/\0+/g, " ").replace(/\s+/g, " ").trim();
  if (!cleaned) return;
  for (const { name, pattern } of KNOWN_EDITORS) {
    const match = cleaned.match(pattern);
    if (match) {
      const exists = hits.some(
        (h) => h.editor === name && h.source === source
      );
      if (!exists) {
        const idx = match.index ?? 0;
        const snippet = cleaned
          .slice(Math.max(0, idx - 18), Math.min(cleaned.length, idx + 44))
          .trim();
        hits.push({ editor: name, source, snippet });
      }
    }
  }
}

function pushAiHit(hit: AiProvenanceHit | null, list: AiProvenanceHit[]): void {
  if (!hit) return;
  const dup = list.some(
    (existing) =>
      existing.origin === hit.origin &&
      existing.generator.toLowerCase() === hit.generator.toLowerCase() &&
      existing.source === hit.source
  );
  if (!dup) list.push(hit);
}

export function detectFormatFromBytes(bytes: Uint8Array): DetectedFormat {
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return "PNG";
  }
  if (
    bytes.length >= 3 &&
    bytes[0] === 0xff &&
    bytes[1] === 0xd8 &&
    bytes[2] === 0xff
  ) {
    return "JPEG";
  }
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return "WEBP";
  }
  return "UNKNOWN";
}

function estimateJpegQualityFromDqt(
  bytes: Uint8Array,
  tableOffset: number
): number | null {
  if (tableOffset + 64 > bytes.length) return null;
  // Standard IJG luminance table baseline entries [0]=16, [1]=11, [2]=10, [3]=16
  const q0 = bytes[tableOffset];
  const q1 = bytes[tableOffset + 1];
  const q2 = bytes[tableOffset + 2];
  const avgRatio = (q0 / 16 + q1 / 11 + q2 / 10) / 3;
  if (avgRatio <= 0) return null;
  const scalePercent = avgRatio * 100;
  let est: number;
  if (scalePercent <= 100) {
    est = Math.round(100 - scalePercent / 2);
  } else {
    est = Math.round(5000 / scalePercent);
  }
  return Math.max(1, Math.min(100, est));
}

function evaluateAspectRatio(
  width: number | null,
  height: number | null
): BinaryWalkResult["aspectNote"] {
  if (!width || !height) return null;
  const ratio = height / width;
  // Common mobile portrait screenshot aspect ratios (16:9 = 1.77 up to 22:9 = 2.44)
  const matchesMobileScreenshot =
    height > width && ratio >= 1.68 && ratio <= 2.45;
  const display =
    height >= width
      ? `1 : ${ratio.toFixed(2)}`
      : `${(width / height).toFixed(2)} : 1`;
  return { ratioText: display, matchesMobileScreenshot };
}

/**
 * Pure zero-dependency ArrayBuffer + DataView binary walker:
 * Parses PNG chunks (including caBX C2PA & AI prompt chunks), JPEG markers
 * (including fragmented APP11 C2PA/JUMBF & DQT tables), and WebP RIFF chunks
 * (VP8X/VP8/VP8L/EXIF/XMP/C2PA) directly from raw file bytes.
 */
export function walkImageBinary(
  buffer: ArrayBuffer,
  fileName = ""
): BinaryWalkResult {
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);
  const format = detectFormatFromBytes(bytes);

  const ext = fileName.split(".").pop()?.toLowerCase() ?? "";
  const extensionMismatch =
    (ext === "png" && format !== "PNG" && format !== "UNKNOWN") ||
    ((ext === "jpg" || ext === "jpeg") &&
      format !== "JPEG" &&
      format !== "UNKNOWN") ||
    (ext === "webp" && format !== "WEBP" && format !== "UNKNOWN");

  const segments: BinarySegment[] = [];
  const textEntries: TextMetadataEntry[] = [];
  const editorHits: EditorSignatureHit[] = [];
  const aiProvenanceHits: AiProvenanceHit[] = [];
  let width: number | null = null;
  let height: number | null = null;
  let hasC2paManifest = false;
  let hasPhotoshopMarker = false;
  let hasAdobeMarker = false;
  let jpegEstimatedQuality: number | null = null;
  let pngDpi: number | null = null;

  if (format === "PNG") {
    let offset = 8;
    while (offset + 12 <= bytes.length) {
      const length = view.getUint32(offset, false);
      const type = decodeAscii(bytes, offset + 4, 4);
      const dataStart = offset + 8;
      const nextOffset = dataStart + length + 4;
      if (nextOffset > bytes.length) break;

      let preview: string | undefined;

      if (type === "IHDR" && length >= 13) {
        width = view.getUint32(dataStart, false);
        height = view.getUint32(dataStart + 4, false);
        const bitDepth = bytes[dataStart + 8];
        const colorType = bytes[dataStart + 9];
        preview = `${width}×${height}  ${bitDepth}-bit  type ${colorType}`;
      } else if (type === "pHYs" && length >= 9) {
        const pxX = view.getUint32(dataStart, false);
        const pxY = view.getUint32(dataStart + 4, false);
        const unit = bytes[dataStart + 8];
        if (unit === 1 && pxX > 0) {
          pngDpi = Math.round(pxX / 39.3701);
          preview = `${pngDpi} DPI`;
        } else {
          preview = `${pxX}×${pxY} aspect`;
        }
      } else if (type === "caBX" && length > 0) {
        hasC2paManifest = true;
        const c2paHit = inspectC2paManifestBytes(
          bytes.subarray(dataStart, dataStart + length),
          "C2PA (PNG caBX)"
        );
        pushAiHit(c2paHit, aiProvenanceHits);
        preview = c2paHit
          ? `${c2paHit.generator} (${length} bytes)`
          : `C2PA manifest (${length} bytes)`;
      } else if (type === "tEXt" && length > 0) {
        let nullPos = -1;
        for (let i = 0; i < length; i++) {
          if (bytes[dataStart + i] === 0) {
            nullPos = i;
            break;
          }
        }
        if (nullPos > 0) {
          const key = decodeAscii(bytes, dataStart, nullPos).trim();
          const value = decodeTextLoose(
            bytes,
            dataStart + nullPos + 1,
            Math.min(length - nullPos - 1, 65_536)
          ).trim();
          textEntries.push({
            source: "PNG tEXt",
            key,
            value: value.slice(0, 240),
          });
          preview = `${key}: ${value.slice(0, 64)}`;
          scanEditorHits(`${key} ${value}`, "PNG tEXt", editorHits);
          pushAiHit(
            scanTextForAiProvenance(key, value, "PNG tEXt"),
            aiProvenanceHits
          );
        }
      } else if (type === "iTXt" && length > 0) {
        // Spec layout: keyword\0 + compressionFlag (1B) + compressionMethod (1B) + langTag\0 + transKey\0 + text
        let nullPos = -1;
        for (let i = 0; i < length; i++) {
          if (bytes[dataStart + i] === 0) {
            nullPos = i;
            break;
          }
        }
        if (nullPos > 0 && nullPos + 2 < length) {
          const key = decodeAscii(bytes, dataStart, nullPos).trim();
          const compressionFlag = bytes[dataStart + nullPos + 1];
          if (compressionFlag === 1) {
            preview = `${key} (compressed ${length} bytes)`;
          } else {
            // Skip compressionFlag (1B), compressionMethod (1B), languageTag\0, translatedKeyword\0
            let pos = nullPos + 3;
            let nullsSkipped = 0;
            while (pos < length && nullsSkipped < 2) {
              if (bytes[dataStart + pos] === 0) nullsSkipped++;
              pos++;
            }
            const textStart = pos < length ? dataStart + pos : dataStart + nullPos + 1;
            const textLen = Math.min(dataStart + length - textStart, 65_536);
            const value = decodeTextLoose(bytes, textStart, textLen)
              .replace(/\0+/g, " ")
              .replace(/\s+/g, " ")
              .trim();
            if (value) {
              textEntries.push({
                source: "PNG iTXt",
                key,
                value: value.slice(0, 240),
              });
              preview = `${key}: ${value.slice(0, 64)}`;
              scanEditorHits(`${key} ${value}`, "PNG iTXt", editorHits);
              pushAiHit(
                scanTextForAiProvenance(key, value, "PNG iTXt"),
                aiProvenanceHits
              );
            }
          }
        }
      } else if (type === "eXIf" || type === "iCCP" || type === "zTXt") {
        preview = `${length} bytes`;
        if (type === "zTXt") {
          // Only inspect the uncompressed keyword prefix before the null separator (bytes after are zlib)
          let nullPos = -1;
          for (let i = 0; i < Math.min(length, 80); i++) {
            if (bytes[dataStart + i] === 0) {
              nullPos = i;
              break;
            }
          }
          if (nullPos > 0) {
            const key = decodeAscii(bytes, dataStart, nullPos).trim();
            preview = `${key} (compressed ${length} bytes)`;
            scanEditorHits(key, "PNG zTXt", editorHits);
          }
        } else {
          // Structured EXIF text tags are parsed cleanly by exifr in metadata/index.ts;
          // avoid scanning raw binary EXIF MakerNotes as AI provenance text.
          const snippet = decodeAscii(bytes, dataStart, Math.min(length, 4096)).trim();
          scanEditorHits(snippet, `PNG ${type}`, editorHits);
        }
      }

      if (type !== "IDAT" || segments.filter((s) => s.code === "IDAT").length < 1) {
        segments.push({
          kind: "png-chunk",
          code: type,
          label:
            type === "IHDR"
              ? "Image Header"
              : type === "IDAT"
                ? "Compressed Image Data"
                : type === "caBX"
                  ? "C2PA Content Credentials"
                  : type === "tEXt" || type === "iTXt" || type === "zTXt"
                    ? "Text Metadata"
                    : type === "pHYs"
                      ? "Physical Pixel Dimensions"
                      : type === "iCCP"
                        ? "ICC Color Profile"
                        : type === "eXIf"
                          ? "Embedded EXIF"
                          : type === "IEND"
                            ? "Image Trailer"
                            : "Ancillary Chunk",
          offset,
          length,
          preview,
        });
      }

      offset = nextOffset;
      if (type === "IEND") break;
    }
  } else if (format === "JPEG") {
    segments.push({
      kind: "jpeg-marker",
      code: "FF D8",
      label: JPEG_MARKER_NAMES[0xd8],
      offset: 0,
      length: 2,
    });

    const app11Fragments: App11Fragment[] = [];
    let offset = 2;
    while (offset + 4 <= bytes.length) {
      if (bytes[offset] !== 0xff) {
        offset++;
        continue;
      }
      while (offset < bytes.length && bytes[offset] === 0xff) offset++;
      if (offset >= bytes.length) break;

      const marker = bytes[offset];
      const markerOffset = offset - 1;
      offset++;

      // Standalone markers without length field
      if (marker === 0xd9 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
        segments.push({
          kind: "jpeg-marker",
          code: `FF ${marker.toString(16).toUpperCase().padStart(2, "0")}`,
          label: JPEG_MARKER_NAMES[marker] ?? "Marker",
          offset: markerOffset,
          length: 2,
        });
        if (marker === 0xd9) break;
        continue;
      }

      if (offset + 2 > bytes.length) break;
      const segLength = view.getUint16(offset, false);
      if (segLength < 2 || offset + segLength > bytes.length) break;

      const payloadStart = offset + 2;
      const payloadLen = segLength - 2;
      let preview: string | undefined;

      if (marker === 0xc0 || marker === 0xc2) {
        if (payloadLen >= 5) {
          height = view.getUint16(payloadStart + 1, false);
          width = view.getUint16(payloadStart + 3, false);
          preview = `${width}×${height}`;
        }
      } else if (marker === 0xdb && payloadLen >= 65) {
        // Walk all quantization sub-tables packed inside this DQT segment (table 0 = luminance)
        let pos = payloadStart;
        const segEnd = payloadStart + payloadLen;
        while (pos < segEnd) {
          const pqTq = bytes[pos];
          const precision = pqTq >> 4;
          const tableId = pqTq & 0x0f;
          const tableBytes = precision === 0 ? 64 : 128;
          if (pos + 1 + tableBytes > segEnd) break;
          if (precision === 0 && tableId === 0) {
            jpegEstimatedQuality = estimateJpegQualityFromDqt(bytes, pos + 1);
            if (jpegEstimatedQuality !== null) {
              preview = `Est. quality ~Q${jpegEstimatedQuality}`;
            }
          }
          pos += 1 + tableBytes;
        }
      } else if (marker === 0xfe) {
        const comment = decodeTextLoose(bytes, payloadStart, payloadLen).trim();
        if (comment) {
          textEntries.push({
            source: "JPEG COM",
            key: "Comment",
            value: comment.slice(0, 240),
          });
          preview = comment.slice(0, 64);
          scanEditorHits(comment, "JPEG COM", editorHits);
          pushAiHit(
            scanTextForAiProvenance("Comment", comment, "JPEG COM"),
            aiProvenanceHits
          );
        }
      } else if (marker === 0xe1) {
        const text = decodeTextLoose(
          bytes,
          payloadStart,
          Math.min(payloadLen, 65_536)
        );
        const isXmp =
          text.includes("adobe.com/xap") ||
          text.includes("x:xmpmeta") ||
          text.includes("<rdf:RDF");
        preview = text.startsWith("Exif")
          ? "EXIF payload"
          : isXmp
            ? "XMP XML payload"
            : `${payloadLen} bytes`;
        scanEditorHits(text, "JPEG APP1", editorHits);
        // Only scan XMP XML directly in the raw walker; structured EXIF tags
        // (Software, Credit, UserComment, Description) are parsed cleanly by exifr
        // in metadata/index.ts so raw binary camera MakerNotes never cause false hits.
        if (isXmp) {
          pushAiHit(
            scanTextForAiProvenance("XMP", text, "XMP (JPEG APP1)"),
            aiProvenanceHits
          );
        }
      } else if (marker === 0xeb) {
        // ISO/IEC 19566-5 JUMBF / C2PA APP11 framing: "JP" (2B) + En (2B) + Z (4B) + payload
        if (
          payloadLen >= 10 &&
          bytes[payloadStart] === 0x4a &&
          bytes[payloadStart + 1] === 0x50
        ) {
          const instance = view.getUint16(payloadStart + 2, false);
          const sequence = view.getUint32(payloadStart + 4, false);
          app11Fragments.push({
            instance,
            sequence,
            payload: bytes.subarray(payloadStart + 8, payloadStart + payloadLen),
          });
          preview = `JUMBF / C2PA packet #${sequence} (${payloadLen} bytes)`;
        } else {
          preview = `APP11 (${payloadLen} bytes)`;
        }
      } else if (marker === 0xed) {
        const text = decodeAscii(bytes, payloadStart, Math.min(payloadLen, 2048));
        // iOS ImageIO and cameras store standard IPTC data in APP13 ("Photoshop 3.0 8BIM").
        // Only treat it as a Photoshop edit marker if explicit Adobe Photoshop app strings appear.
        const explicitPhotoshop = /adobe\s+photoshop|photoshop\s+(?:cc|cs\d?|20\d\d)/i.test(text);
        if (explicitPhotoshop) {
          hasPhotoshopMarker = true;
        }
        preview = explicitPhotoshop ? "Adobe Photoshop APP13" : "IPTC / 8BIM metadata";
        scanEditorHits(text, "JPEG APP13", editorHits);
      } else if (marker === 0xee) {
        hasAdobeMarker = true;
        preview = "Adobe transform marker";
      }

      const code = `FF ${marker.toString(16).toUpperCase().padStart(2, "0")}`;
      segments.push({
        kind: "jpeg-marker",
        code,
        label: JPEG_MARKER_NAMES[marker] ?? `Marker 0x${marker.toString(16).toUpperCase()}`,
        offset: markerOffset,
        length: segLength,
        preview,
      });

      offset += segLength;
      // Stop walking once entropy-coded pixel scan begins
      if (marker === 0xda) break;
    }

    if (app11Fragments.length > 0) {
      const stores = reassembleApp11Jumbf(app11Fragments);
      for (const store of stores) {
        const hit = inspectC2paManifestBytes(store, "C2PA (JPEG APP11)");
        if (hit) {
          hasC2paManifest = true;
          pushAiHit(hit, aiProvenanceHits);
        }
      }
    }
  } else if (format === "WEBP") {
    let offset = 12;
    while (offset + 8 <= bytes.length) {
      const fourcc = decodeAscii(bytes, offset, 4);
      const chunkSize = view.getUint32(offset + 4, true);
      const dataStart = offset + 8;
      if (dataStart + chunkSize > bytes.length) break;

      let preview: string | undefined;

      if (fourcc === "VP8X" && chunkSize >= 10) {
        width =
          1 +
          (bytes[dataStart + 4] |
            (bytes[dataStart + 5] << 8) |
            (bytes[dataStart + 6] << 16));
        height =
          1 +
          (bytes[dataStart + 7] |
            (bytes[dataStart + 8] << 8) |
            (bytes[dataStart + 9] << 16));
        preview = `${width}×${height}`;
      } else if (
        fourcc === "VP8 " &&
        width === null &&
        chunkSize >= 10 &&
        bytes[dataStart + 3] === 0x9d &&
        bytes[dataStart + 4] === 0x01 &&
        bytes[dataStart + 5] === 0x2a
      ) {
        width = view.getUint16(dataStart + 6, true) & 0x3fff;
        height = view.getUint16(dataStart + 8, true) & 0x3fff;
        preview = `${width}×${height}`;
      } else if (
        fourcc === "VP8L" &&
        width === null &&
        chunkSize >= 5 &&
        bytes[dataStart] === 0x2f
      ) {
        const bits = view.getUint32(dataStart + 1, true);
        width = (bits & 0x3fff) + 1;
        height = ((bits >>> 14) & 0x3fff) + 1;
        preview = `${width}×${height} lossless`;
      } else if (fourcc === "C2PA" && chunkSize > 0) {
        hasC2paManifest = true;
        const c2paHit = inspectC2paManifestBytes(
          bytes.subarray(dataStart, dataStart + chunkSize),
          "C2PA (WebP)"
        );
        pushAiHit(c2paHit, aiProvenanceHits);
        preview = c2paHit
          ? `${c2paHit.generator} (${chunkSize} bytes)`
          : `C2PA manifest (${chunkSize} bytes)`;
      } else if (fourcc === "XMP " && chunkSize > 0) {
        const text = decodeTextLoose(
          bytes,
          dataStart,
          Math.min(chunkSize, 65_536)
        );
        preview = `XMP XML (${chunkSize} bytes)`;
        scanEditorHits(text, "WebP XMP", editorHits);
        pushAiHit(
          scanTextForAiProvenance("XMP", text, "WebP XMP"),
          aiProvenanceHits
        );
      } else if (fourcc === "EXIF" && chunkSize > 0) {
        const text = decodeTextLoose(
          bytes,
          dataStart,
          Math.min(chunkSize, 4096)
        );
        preview = `EXIF (${chunkSize} bytes)`;
        scanEditorHits(text, "WebP EXIF", editorHits);
      }

      segments.push({
        kind: "webp-chunk",
        code: fourcc.trim(),
        label:
          fourcc === "VP8X"
            ? "Extended WebP Header"
            : fourcc === "VP8 "
              ? "Lossy VP8 Image"
              : fourcc === "VP8L"
                ? "Lossless VP8L Image"
                : fourcc === "C2PA"
                  ? "C2PA Content Credentials"
                  : fourcc === "XMP "
                    ? "XMP Metadata"
                    : fourcc === "EXIF"
                      ? "Embedded EXIF"
                      : fourcc === "ICCP"
                        ? "ICC Color Profile"
                        : "WebP RIFF Chunk",
        offset,
        length: chunkSize,
        preview,
      });

      // RIFF chunks are padded to even byte boundaries
      offset = dataStart + chunkSize + (chunkSize & 1);
    }
  }

  return {
    format,
    fileSize: bytes.length,
    width,
    height,
    extensionMismatch,
    segments,
    textEntries,
    editorHits,
    aiProvenanceHits,
    hasC2paManifest,
    hasPhotoshopMarker,
    hasAdobeMarker,
    jpegEstimatedQuality,
    pngDpi,
    aspectNote: evaluateAspectRatio(width, height),
  };
}
