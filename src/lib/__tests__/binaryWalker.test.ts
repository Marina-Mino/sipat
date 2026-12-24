import { describe, expect, it } from "vitest";
import {
  buildC2paJumbfBox,
  crc32,
  injectJpegC2paApp11,
  injectJpegComment,
  injectPngCabxChunk,
  injectPngTextChunk,
} from "../demo/binaryInject";
import { inspectImageMetadata } from "../metadata";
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

    const report = await inspectImageMetadata(buf.buffer, "messenger-receipt.jpg");
    expect(report.binary.jpegEstimatedQuality).toBeGreaterThanOrEqual(72);
    expect(report.binary.jpegEstimatedQuality).toBeLessThanOrEqual(76);
    expect(report.hasSuspiciousSignal).toBe(false);
    expect(report.findings.some((f) => f.code === "LOW_QUALITY_JPEG" && f.severity === "info")).toBe(
      true
    );
  });

  it("reassembles fragmented JPEG APP11 C2PA packets and identifies OpenAI / ChatGPT trainedAlgorithmicMedia", async () => {
    const jumbf = buildC2paJumbfBox({
      generator: "OpenAI / ChatGPT GPT-Image",
      digitalSourceType: "trainedAlgorithmicMedia",
    });
    // Split JUMBF payload across two APP11 packets (Z=1 and Z=2) to test real multi-packet reassembly
    const split = Math.floor(jumbf.length / 2);
    const part1 = jumbf.subarray(0, split);
    const part2 = jumbf.subarray(split);

    const makeApp11 = (seq: number, payload: Uint8Array) => {
      const segLen = 2 + 8 + payload.length;
      const seg = new Uint8Array(2 + segLen);
      const v = new DataView(seg.buffer);
      seg[0] = 0xff;
      seg[1] = 0xeb;
      v.setUint16(2, segLen, false);
      seg[4] = 0x4a; // 'J'
      seg[5] = 0x50; // 'P'
      v.setUint16(6, 1, false); // En = 1
      v.setUint32(8, seq, false); // Z = seq
      seg.set(payload, 12);
      return seg;
    };

    const seg1 = makeApp11(1, part1);
    const seg2 = makeApp11(2, part2);
    const jpg = new Uint8Array(2 + seg1.length + seg2.length + 2);
    jpg[0] = 0xff;
    jpg[1] = 0xd8;
    jpg.set(seg1, 2);
    jpg.set(seg2, 2 + seg1.length);
    jpg[jpg.length - 2] = 0xff;
    jpg[jpg.length - 1] = 0xd9;

    const report = await inspectImageMetadata(jpg.buffer, "ai-receipt.jpg");
    expect(report.binary.hasC2paManifest).toBe(true);
    expect(report.aiProvenance?.origin).toBe("ai-generated");
    expect(report.aiProvenance?.generator).toBe("OpenAI / ChatGPT");
    expect(report.hasSuspiciousSignal).toBe(true);
    expect(report.findings.some((f) => f.code === "AI_GENERATED_PROVENANCE")).toBe(true);
  });

  it("detects PNG caBX C2PA AI-edited provenance (Google Gemini compositeWithTrainedAlgorithmicMedia)", async () => {
    const png = buildMinimalPng(1080, 1920);
    const jumbf = buildC2paJumbfBox({
      generator: "Google Gemini Imagen 3",
      digitalSourceType: "compositeWithTrainedAlgorithmicMedia",
      action: "c2pa.edited",
    });
    const tagged = injectPngCabxChunk(png, jumbf);
    const ab = tagged.buffer.slice(
      tagged.byteOffset,
      tagged.byteOffset + tagged.byteLength
    ) as ArrayBuffer;

    const report = await inspectImageMetadata(ab, "gemini-edit.png");
    expect(report.binary.hasC2paManifest).toBe(true);
    expect(report.aiProvenance?.origin).toBe("ai-edited");
    expect(report.aiProvenance?.generator).toBe("Google Gemini / Imagen");
    expect(report.hasSuspiciousSignal).toBe(true);
  });

  it("treats camera-signed C2PA digitalCapture as clean trust info (zero false positives)", async () => {
    const jpg = buildMinimalJpeg(1200, 1600);
    const signed = injectJpegC2paApp11(jpg, {
      generator: "Leica M11-P Camera Firmware",
      digitalSourceType: "digitalCapture",
    });
    const ab = signed.buffer.slice(
      signed.byteOffset,
      signed.byteOffset + signed.byteLength
    ) as ArrayBuffer;

    const report = await inspectImageMetadata(ab, "leica-real.jpg");
    expect(report.binary.hasC2paManifest).toBe(true);
    expect(report.aiProvenance?.origin).toBe("camera-signed");
    expect(report.hasSuspiciousSignal).toBe(false);
    expect(
      report.findings.some((f) => f.code === "C2PA_CAMERA_SIGNED" && f.severity === "info")
    ).toBe(true);
  });

  it("walks WebP RIFF chunks (VP8X dimensions + XMP Made with Google AI)", async () => {
    const enc = new TextEncoder();
    const xmpText = enc.encode(
      '<x:xmpmeta><rdf:Description iptcExt:DigitalSourceType="http://cv.iptc.org/newscodes/digitalsourcetype/trainedAlgorithmicMedia" photoshop:Credit="Made with Google AI"/></x:xmpmeta>'
    );
    const xmpPad = xmpText.length & 1;

    // VP8X (10 bytes): 4B flags + 3B (width-1=1023) + 3B (height-1=1535)
    const vp8x = new Uint8Array(10);
    vp8x[0] = 0x04; // XMP flag
    const wMinus1 = 1023;
    const hMinus1 = 1535;
    vp8x[4] = wMinus1 & 0xff;
    vp8x[5] = (wMinus1 >> 8) & 0xff;
    vp8x[6] = (wMinus1 >> 16) & 0xff;
    vp8x[7] = hMinus1 & 0xff;
    vp8x[8] = (hMinus1 >> 8) & 0xff;
    vp8x[9] = (hMinus1 >> 16) & 0xff;

    const riffPayloadSize = 4 + (8 + vp8x.length) + (8 + xmpText.length + xmpPad);
    const webp = new Uint8Array(8 + riffPayloadSize);
    const v = new DataView(webp.buffer);
    webp.set(enc.encode("RIFF"), 0);
    v.setUint32(4, riffPayloadSize, true);
    webp.set(enc.encode("WEBP"), 8);
    // VP8X chunk
    webp.set(enc.encode("VP8X"), 12);
    v.setUint32(16, vp8x.length, true);
    webp.set(vp8x, 20);
    // XMP chunk
    const xmpOff = 20 + vp8x.length;
    webp.set(enc.encode("XMP "), xmpOff);
    v.setUint32(xmpOff + 4, xmpText.length, true);
    webp.set(xmpText, xmpOff + 8);

    const report = await inspectImageMetadata(webp.buffer, "gemini-receipt.webp");
    expect(report.binary.format).toBe("WEBP");
    expect(report.binary.width).toBe(1024);
    expect(report.binary.height).toBe(1536);
    expect(report.aiProvenance?.origin).toBe("ai-generated");
    expect(report.aiProvenance?.generator).toBe("Google Gemini / Imagen");
    expect(report.hasSuspiciousSignal).toBe(true);
  });

  it("detects open-weights Stable Diffusion parameters and ComfyUI workflow PNG chunks", () => {
    const png = buildMinimalPng(768, 1280);
    const sdPng = injectPngTextChunk(
      png,
      "parameters",
      "GCash receipt screenshot\nSteps: 28, Sampler: Euler a, CFG scale: 7, Seed: 42190231"
    );
    const sdRes = walkImageBinary(
      sdPng.buffer.slice(sdPng.byteOffset, sdPng.byteOffset + sdPng.byteLength) as ArrayBuffer,
      "sd.png"
    );
    expect(sdRes.aiProvenanceHits[0]?.generator).toContain("Stable Diffusion");

    const comfyPng = injectPngTextChunk(
      png,
      "prompt",
      '{"3":{"class_type":"KSampler","inputs":{"seed":999}}}'
    );
    const comfyRes = walkImageBinary(
      comfyPng.buffer.slice(comfyPng.byteOffset, comfyPng.byteOffset + comfyPng.byteLength) as ArrayBuffer,
      "comfy.png"
    );
    expect(comfyRes.aiProvenanceHits[0]?.generator).toBe("ComfyUI");
  });

  it("flags synthetic non-device PNG export DPI (<45 DPI in pHYs) while leaving iOS 144 DPI clean", async () => {
    const injectPhys = (base: Uint8Array, pxPerMeter: number) => {
      // Insert a 9-byte pHYs chunk right after the 33-byte PNG signature + IHDR
      const chunk = new Uint8Array(12 + 9);
      const v = new DataView(chunk.buffer);
      v.setUint32(0, 9, false);
      chunk[4] = 0x70; // p
      chunk[5] = 0x48; // H
      chunk[6] = 0x59; // Y
      chunk[7] = 0x73; // s
      v.setUint32(8, pxPerMeter, false);
      v.setUint32(12, pxPerMeter, false);
      chunk[16] = 1; // meters
      const out = new Uint8Array(base.length + chunk.length);
      out.set(base.subarray(0, 33), 0);
      out.set(chunk, 33);
      out.set(base.subarray(33), 33 + chunk.length);
      return out;
    };

    const base = buildMinimalPng(1000, 1414);
    const fake25 = injectPhys(base, 1000); // 25 DPI (headless SVG/HTML template export)
    const fakeReport = await inspectImageMetadata(fake25.buffer, "template.png");
    expect(fakeReport.binary.pngDpi).toBe(25);
    expect(fakeReport.hasSuspiciousSignal).toBe(true);
    expect(fakeReport.findings.some((f) => f.code === "SYNTHETIC_EXPORT_DPI")).toBe(true);

    const ios144 = injectPhys(base, 5669); // 144 DPI (real iOS screenshot)
    const iosReport = await inspectImageMetadata(ios144.buffer, "ios-real.png");
    expect(iosReport.binary.pngDpi).toBe(144);
    expect(iosReport.hasSuspiciousSignal).toBe(false);
  });

  it("red-team: raw binary JPEG EXIF MakerNotes with 'xai'/'firefly' do not false-flag AI provenance, while explicit XMP disclosures still trigger", () => {
    const enc = new TextEncoder();
    const makeApp1Jpeg = (payload: Uint8Array) => {
      const segLen = payload.length + 2;
      const buf = new Uint8Array(2 + 2 + segLen + 2);
      const v = new DataView(buf.buffer);
      buf[0] = 0xff;
      buf[1] = 0xd8;
      buf[2] = 0xff;
      buf[3] = 0xe1; // APP1
      v.setUint16(4, segLen, false);
      buf.set(payload, 6);
      buf[6 + payload.length] = 0xff;
      buf[7 + payload.length] = 0xd9;
      return buf;
    };

    // Real camera EXIF binary MakerNote blob accidentally containing ASCII "xai" and "Firefly Cafe"
    const cameraExif = makeApp1Jpeg(
      enc.encode("Exif\x00\x00II*\x00MakerNote\x00xai\x00Firefly Cafe Manila\x00recraft")
    );
    const cameraRes = walkImageBinary(cameraExif.buffer, "IMG_2026.jpg");
    expect(cameraRes.aiProvenanceHits).toEqual([]);

    // Explicit Adobe Firefly / x.ai disclosure inside XMP XML MUST still trigger
    const xmpAi = makeApp1Jpeg(
      enc.encode(
        'http://ns.adobe.com/xap/1.0/\x00<x:xmpmeta><rdf:Description xmp:CreatorTool="Adobe Firefly 3"/></x:xmpmeta>'
      )
    );
    const aiRes = walkImageBinary(xmpAi.buffer, "firefly.jpg");
    expect(aiRes.aiProvenanceHits.length).toBe(1);
    expect(aiRes.aiProvenanceHits[0].generator).toBe("Adobe Firefly");
  });

  it("red-team: compressed PNG iTXt (compressionFlag=1) is not scanned as garbled ASCII text", () => {
    const base = buildMinimalPng(540, 820);
    // Build spec PNG iTXt chunk: keyword="XML:com.adobe.xmp\0" + compFlag=1 + compMethod=0 + lang\0 + trans\0 + fake zlib bytes
    const enc = new TextEncoder();
    const kw = enc.encode("XML:com.adobe.xmp");
    const fakeZlib = enc.encode("\x78\x9cCanvaFakeCompressedNoise");
    const payload = new Uint8Array(kw.length + 1 + 1 + 1 + 1 + 1 + fakeZlib.length);
    payload.set(kw, 0);
    payload[kw.length] = 0; // null
    payload[kw.length + 1] = 1; // compressionFlag = 1 (compressed)
    payload[kw.length + 2] = 0; // compressionMethod = 0
    payload[kw.length + 3] = 0; // empty languageTag
    payload[kw.length + 4] = 0; // empty translatedKeyword
    payload.set(fakeZlib, kw.length + 5);

    const chunk = new Uint8Array(12 + payload.length);
    const v = new DataView(chunk.buffer);
    v.setUint32(0, payload.length, false);
    chunk.set(enc.encode("iTXt"), 4);
    chunk.set(payload, 8);
    v.setUint32(8 + payload.length, crc32(chunk.subarray(4, 8 + payload.length)), false);

    const png = new Uint8Array(base.length + chunk.length);
    png.set(base.subarray(0, 33), 0);
    png.set(chunk, 33);
    png.set(base.subarray(33), 33 + chunk.length);

    const res = walkImageBinary(png.buffer, "compressed-itxt.png");
    expect(res.textEntries).toEqual([]);
    expect(res.editorHits).toEqual([]);
    expect(res.segments.some((s) => s.code === "iTXt" && s.preview?.includes("compressed"))).toBe(
      true
    );
  });
});
