import { describe, expect, it } from "vitest";
import {
  crc32,
  injectJpegComment,
  injectPngTextChunk,
} from "../demo/binaryInject";
import { walkImageBinary } from "../metadata/binaryWalker";

function buildMinimalPng(width: number, height: number): Uint8Array {
  const sig = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  // IHDR chunk (13 bytes payload)
  const ihdr = new Uint8Array(4 + 4 + 13 + 4);
  const v = new DataView(ihdr.buffer);
  v.setUint32(0, 13, false);
  ihdr.set([0x49, 0x48, 0x44, 0x52], 4); // "IHDR"
  v.setUint32(8, width, false);
  v.setUint32(12, height, false);
  ihdr[16] = 8; // bit depth
  ihdr[17] = 6; // RGBA
  v.setUint32(21, crc32(ihdr.subarray(4, 21)), false);

  // IEND chunk
  const iend = new Uint8Array(12);
  const iv = new DataView(iend.buffer);
  iv.setUint32(0, 0, false);
  iend.set([0x49, 0x45, 0x4e, 0x44], 4);
  iv.setUint32(8, crc32(iend.subarray(4, 8)), false);

  const out = new Uint8Array(sig.length + ihdr.length + iend.length);
  out.set(sig, 0);
  out.set(ihdr, sig.length);
  out.set(iend, sig.length + ihdr.length);
  return out;
}

function buildMinimalJpeg(width: number, height: number): Uint8Array {
  // SOI + SOF0 + EOI
  const sofPayloadLen = 2 + 1 + 2 + 2 + 1;
  const out = new Uint8Array(2 + 2 + sofPayloadLen + 2);
  const v = new DataView(out.buffer);
  out[0] = 0xff;
  out[1] = 0xd8; // SOI
  out[2] = 0xff;
  out[3] = 0xc0; // SOF0
  v.setUint16(4, sofPayloadLen, false);
  out[6] = 8; // precision
  v.setUint16(7, height, false);
  v.setUint16(9, width, false);
  out[11] = 3; // components
  out[12] = 0xff;
  out[13] = 0xd9; // EOI
  return out;
}

describe("binaryInject + binaryWalker round-trip", () => {
  it("computes standard IEEE CRC32 for known ASCII input", () => {
    const bytes = new TextEncoder().encode("123456789");
    expect(crc32(bytes)).toBe(0xcbf43926);
  });

  it("injects a spec-valid PNG tEXt chunk that walkImageBinary parses cleanly", () => {
    const png = buildMinimalPng(540, 820);
    const tagged = injectPngTextChunk(png, "Software", "Photopea Web Editor 5.6");
    const ab = tagged.buffer.slice(
      tagged.byteOffset,
      tagged.byteOffset + tagged.byteLength
    ) as ArrayBuffer;

    const result = walkImageBinary(ab, "receipt.png");
    expect(result.format).toBe("PNG");
    expect(result.width).toBe(540);
    expect(result.height).toBe(820);
    expect(result.extensionMismatch).toBe(false);
    expect(result.textEntries).toContainEqual({
      source: "PNG tEXt",
      key: "Software",
      value: "Photopea Web Editor 5.6",
    });
    expect(result.editorHits.some((h) => h.editor === "Photopea")).toBe(true);
  });

  it("injects a spec-valid JPEG COM segment and detects Canva signature", () => {
    const jpg = buildMinimalJpeg(540, 960);
    const tagged = injectJpegComment(jpg, "Exported with Canva 2.4");
    const ab = tagged.buffer.slice(
      tagged.byteOffset,
      tagged.byteOffset + tagged.byteLength
    ) as ArrayBuffer;

    const result = walkImageBinary(ab, "gcash.jpg");
    expect(result.format).toBe("JPEG");
    expect(result.width).toBe(540);
    expect(result.height).toBe(960);
    expect(result.aspectNote?.matchesMobileScreenshot).toBe(true);
    expect(result.editorHits.some((h) => h.editor === "Canva")).toBe(true);
  });

  it("flags file extension mismatch when a PNG is disguised as .jpg", () => {
    const png = buildMinimalPng(400, 700);
    const ab = png.buffer.slice(
      png.byteOffset,
      png.byteOffset + png.byteLength
    ) as ArrayBuffer;
    const result = walkImageBinary(ab, "fake-receipt.jpg");
    expect(result.format).toBe("PNG");
    expect(result.extensionMismatch).toBe(true);
  });

  it("treats standard iOS/camera JPEG APP13 IPTC 8BIM containers as neutral metadata", () => {
    const payload = new TextEncoder().encode("Photoshop 3.0\x008BIM\x04\x04\x00\x00");
    const segLen = payload.length + 2;
    const buf = new Uint8Array(2 + 2 + segLen + 2);
    const v = new DataView(buf.buffer);
    buf[0] = 0xff;
    buf[1] = 0xd8;
    buf[2] = 0xff;
    buf[3] = 0xed; // APP13
    v.setUint16(4, segLen, false);
    buf.set(payload, 6);
    buf[6 + payload.length] = 0xff;
    buf[7 + payload.length] = 0xd9;

    const result = walkImageBinary(buf.buffer, "IMG_5736.JPG");
    expect(result.hasPhotoshopMarker).toBe(false);
    expect(result.editorHits).toEqual([]);
  });

  it("flags explicit Adobe Photoshop signatures inside JPEG APP13", () => {
    const payload = new TextEncoder().encode(
      "Photoshop 3.0\x008BIM Adobe Photoshop 2025 (Macintosh)"
    );
    const segLen = payload.length + 2;
    const buf = new Uint8Array(2 + 2 + segLen + 2);
    const v = new DataView(buf.buffer);
    buf[0] = 0xff;
    buf[1] = 0xd8;
    buf[2] = 0xff;
    buf[3] = 0xed; // APP13
    v.setUint16(4, segLen, false);
    buf.set(payload, 6);
    buf[6 + payload.length] = 0xff;
    buf[7 + payload.length] = 0xd9;

    const result = walkImageBinary(buf.buffer, "edited.jpg");
    expect(result.hasPhotoshopMarker).toBe(true);
    expect(result.editorHits.some((h) => h.editor === "Adobe Photoshop")).toBe(
      true
    );
  });

  it("detects popular PH mobile scam editors like PixelLab in PNG chunks without double-counting", async () => {
    const png = buildMinimalPng(1080, 2400);
    const tagged = injectPngTextChunk(png, "Software", "PixelLab by ImaginStudio");
    const ab = tagged.buffer.slice(
      tagged.byteOffset,
      tagged.byteOffset + tagged.byteLength
    ) as ArrayBuffer;

    const result = walkImageBinary(ab, "receipt.png");
    expect(result.editorHits.some((h) => h.editor === "PixelLab")).toBe(true);

    const { inspectImageMetadata } = await import("../metadata");
    const report = await inspectImageMetadata(ab, "receipt.png");
    expect(report.binary.editorHits.length).toBe(1);
    expect(report.binary.editorHits[0].editor).toBe("PixelLab");
  });

  it("parses multi-table JPEG DQT segments and flags low-Q chat recompression as info-only", async () => {
    // Build SOI + combined DQT (chroma table 1 first, luminance table 0 second @ Q=75) + EOI
    const dqtPayloadLen = 2 + (1 + 64) + (1 + 64);
    const buf = new Uint8Array(2 + 2 + dqtPayloadLen + 2);
    const v = new DataView(buf.buffer);
    buf[0] = 0xff;
    buf[1] = 0xd8; // SOI
    buf[2] = 0xff;
    buf[3] = 0xdb; // DQT
    v.setUint16(4, dqtPayloadLen, false);
    // Sub-table 1: chroma (tableId = 1, 8-bit)
    buf[6] = 0x01;
    buf.fill(20, 7, 7 + 64);
    // Sub-table 2: luminance (tableId = 0, 8-bit) scaled for ~Q75 (50% of IJG baseline: 8, 6, 5)
    const lumOff = 6 + 65;
    buf[lumOff] = 0x00;
    buf[lumOff + 1] = 8;
    buf[lumOff + 2] = 6;
    buf[lumOff + 3] = 5;
    buf.fill(12, lumOff + 4, lumOff + 65);
    buf[buf.length - 2] = 0xff;
    buf[buf.length - 1] = 0xd9;

    const { inspectImageMetadata } = await import("../metadata");
    const report = await inspectImageMetadata(buf.buffer, "messenger-receipt.jpg");
    expect(report.binary.jpegEstimatedQuality).toBeGreaterThanOrEqual(72);
    expect(report.binary.jpegEstimatedQuality).toBeLessThanOrEqual(76);
    expect(report.hasSuspiciousSignal).toBe(false);
    expect(report.findings.some((f) => f.code === "LOW_QUALITY_JPEG" && f.severity === "info")).toBe(
      true
    );
  });
});
