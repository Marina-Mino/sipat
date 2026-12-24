import { describe, expect, it } from "vitest";
import { detectCardOverflowHotspots } from "../forensics/cardGeometry";
import { computeChromaEdgeScalar } from "../forensics/chroma";
import { computeCoverUpScalar } from "../forensics/coverup";
import { computeElaScalar } from "../forensics/ela";
import { detectHotspots } from "../forensics/hotspots";
import { computeNoiseScalar } from "../forensics/noise";
import { renderScalarToRgba } from "../forensics/palette";
import { analyzeSyntheticUiSurface } from "../forensics/syntheticUi";
import { detectTextSpliceHotspots } from "../forensics/textForensics";

function makeSolidRgba(
  width: number,
  height: number,
  r: number,
  g: number,
  b: number
): Uint8ClampedArray {
  const buf = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    const p = i * 4;
    buf[p] = r;
    buf[p + 1] = g;
    buf[p + 2] = b;
    buf[p + 3] = 255;
  }
  return buf;
}

function paintRect(
  buf: Uint8ClampedArray,
  width: number,
  x0: number,
  y0: number,
  w: number,
  h: number,
  r: number,
  g: number,
  b: number
) {
  for (let y = y0; y < y0 + h; y++) {
    for (let x = x0; x < x0 + w; x++) {
      const p = (y * width + x) * 4;
      buf[p] = r;
      buf[p + 1] = g;
      buf[p + 2] = b;
      buf[p + 3] = 255;
    }
  }
}

describe("pixel forensics engine", () => {
  it("ELA spikes sharply on a spliced region and stays zero on identical pixels", () => {
    const W = 160;
    const H = 160;
    const orig = makeSolidRgba(W, H, 255, 255, 255);
    const recomp = makeSolidRgba(W, H, 255, 255, 255);
    paintRect(recomp, W, 60, 50, 32, 24, 240, 240, 240);

    const scalar = computeElaScalar(orig, recomp, W, H);
    expect(scalar[10 * W + 10]).toBe(0);
    expect(scalar[60 * W + 70]).toBeGreaterThan(200);

    const pins = detectHotspots(scalar, W, H, "ela");
    expect(pins.length).toBeGreaterThanOrEqual(1);
    expect(pins[0].cx).toBeGreaterThan(0.3);
    expect(pins[0].cx).toBeLessThan(0.7);
    expect(pins[0].cy).toBeGreaterThan(0.25);
    expect(pins[0].cy).toBeLessThan(0.55);
  });

  it("Cover-Up X-Ray exposes a near-invisible #F8F9FC paint-over box while ignoring visible #EAEFF5 UI cards", () => {
    const W = 160;
    const H = 160;
    const img = makeSolidRgba(W, H, 255, 255, 255);
    // Subtle paint-over box barely visible to the human eye
    paintRect(img, W, 40, 60, 50, 24, 248, 249, 252);

    const scalar = computeCoverUpScalar(img, W, H);
    expect(scalar[10 * W + 10]).toBe(0);
    expect(scalar[70 * W + 60]).toBeGreaterThan(150);

    const pins = detectHotspots(scalar, W, H, "coverup");
    expect(pins.length).toBe(1);
    expect(pins[0].zScore).toBeGreaterThan(2.5);

    // Visible light-gray UI card (#EAEFF5) must NOT trigger a cover-up false positive
    const uiCardImg = makeSolidRgba(W, H, 255, 255, 255);
    paintRect(uiCardImg, W, 20, 110, 120, 28, 234, 239, 245);
    const uiScalar = computeCoverUpScalar(uiCardImg, W, H);
    expect(detectHotspots(uiScalar, W, H, "coverup", { minTileEnergy: 58 })).toEqual([]);
  });

  it("ignores legitimate full-width two-tone GCash receipt sections while still flagging localized cover-up boxes", () => {
    const W = 240;
    const H = 360;
    // Outer blue GCash frame (#007DFE)
    const cleanTwoTone = makeSolidRgba(W, H, 0, 125, 254);
    // Top pure white receipt card (#FFFFFF) with a real GCash pale-blue phone pill (#EEF5FF)
    paintRect(cleanTwoTone, W, 18, 24, 204, 170, 255, 255, 255);
    paintRect(cleanTwoTone, W, 62, 46, 116, 24, 238, 245, 255);
    // Bottom full-width subtly tinted Ref No. stub (#F8FAFC)
    paintRect(cleanTwoTone, W, 18, 194, 204, 140, 248, 250, 252);

    const cleanScalar = computeCoverUpScalar(cleanTwoTone, W, H);
    expect(
      detectHotspots(cleanScalar, W, H, "coverup", {
        zThreshold: 2.75,
        minTileEnergy: 64,
      })
    ).toEqual([]);

    // Now paint a localized #F8F9FC cover-up box inside the white amount section
    const tamperedTwoTone = new Uint8ClampedArray(cleanTwoTone);
    paintRect(tamperedTwoTone, W, 56, 84, 128, 42, 248, 249, 252);
    const tamperedScalar = computeCoverUpScalar(tamperedTwoTone, W, H);
    const pins = detectHotspots(tamperedScalar, W, H, "coverup", {
      zThreshold: 2.75,
      minTileEnergy: 64,
    });
    expect(pins.length).toBe(1);
    expect(pins[0].cy).toBeGreaterThan(0.2);
    expect(pins[0].cy).toBeLessThan(0.45);
  });

  it("emits zero false-positive hotspots on a uniform untouched image", () => {
    const W = 160;
    const H = 160;
    const clean = makeSolidRgba(W, H, 255, 255, 255);
    const coverScalar = computeCoverUpScalar(clean, W, H);
    const elaScalar = computeElaScalar(clean, clean, W, H);
    expect(detectHotspots(coverScalar, W, H, "coverup")).toEqual([]);
    expect(detectHotspots(elaScalar, W, H, "ela")).toEqual([]);
  });

  it("Noise Floor and Chroma/Edge detect localized edge and color anomalies", () => {
    const W = 80;
    const H = 80;
    const img = makeSolidRgba(W, H, 250, 250, 250);
    paintRect(img, W, 30, 30, 12, 12, 20, 80, 220);

    const noise = computeNoiseScalar(img, W, H);
    const chroma = computeChromaEdgeScalar(img, W, H);

    expect(noise[10 * W + 10]).toBe(0);
    expect(noise[30 * W + 30]).toBeGreaterThan(50);
    expect(chroma[10 * W + 10]).toBe(0);
    expect(chroma[35 * W + 35]).toBeGreaterThan(50);
  });

  it("supports Dark Mode receipts in Cover-Up X-Ray without flagging two-tone dark sections", () => {
    const W = 240;
    const H = 320;
    // Neutral Dark Mode Maya/social receipt (#141619 top, #1C1E22 bottom full-width band)
    const darkClean = makeSolidRgba(W, H, 20, 22, 25);
    paintRect(darkClean, W, 0, 180, W, 140, 28, 30, 34);

    const cleanScalar = computeCoverUpScalar(darkClean, W, H);
    expect(
      detectHotspots(cleanScalar, W, H, "coverup", {
        zThreshold: 2.75,
        minTileEnergy: 64,
      })
    ).toEqual([]);

    // Localized slightly lighter charcoal paint-over patch (#1F2227) over the amount
    const darkTampered = new Uint8ClampedArray(darkClean);
    paintRect(darkTampered, W, 56, 70, 128, 44, 29, 32, 37);
    const tamperedScalar = computeCoverUpScalar(darkTampered, W, H);
    const pins = detectHotspots(tamperedScalar, W, H, "coverup", {
      zThreshold: 2.75,
      minTileEnergy: 64,
    });
    expect(pins.length).toBe(1);
    expect(pins[0].cy).toBeGreaterThan(0.2);
    expect(pins[0].cy).toBeLessThan(0.42);
  });

  it("dampens single-pass QR/high-contrast binary edges in ELA and ignores top OS status-bar specks", () => {
    const W = 160;
    const H = 160;
    const orig = makeSolidRgba(W, H, 255, 255, 255);
    // Draw a sharp 4x4 black/white QR-like block inside (60..92, 60..92)
    for (let y = 60; y < 92; y += 4) {
      for (let x = 60; x < 92; x += 4) {
        if (((x + y) / 4) % 2 === 0) {
          paintRect(orig, W, x, y, 4, 4, 0, 0, 0);
        }
      }
    }
    // Simulate mild single-pass JPEG edge ringing (+4 levels ONLY on QR boundary pixels)
    const recomp = new Uint8ClampedArray(orig);
    for (let y = 60; y < 92; y++) {
      for (let x = 60; x < 92; x++) {
        const p = (y * W + x) * 4;
        if (orig[p] === 0) {
          recomp[p] = 4;
          recomp[p + 1] = 4;
          recomp[p + 2] = 4;
        }
      }
    }
    const elaScalar = computeElaScalar(orig, recomp, W, H);
    expect(
      detectHotspots(elaScalar, W, H, "ela", {
        zThreshold: 3.1,
        minTileEnergy: 48,
      })
    ).toEqual([]);

    // Isolated 1-tile speck on the top OS status bar row (y = 0..9) must be skipped
    const speck = new Float32Array(W * H);
    for (let y = 2; y < 9; y++) {
      for (let x = 142; x < 149; x++) {
        speck[y * W + x] = 180;
      }
    }
    expect(detectHotspots(speck, W, H, "ela")).toEqual([]);
  });

  it("Synthetic UI Surface auditor stays clean on real flat receipts and camera EXIF photos, but catches pervasive VAE micro-grain", () => {
    const W = 240;
    const H = 320;

    // 1. Clean native OS two-tone receipt (#FFFFFF top + #F8FAFC bottom) -> NOT flagged
    const cleanReceipt = makeSolidRgba(W, H, 255, 255, 255);
    paintRect(cleanReceipt, W, 0, 180, W, 140, 248, 250, 252);
    const cleanRes = analyzeSyntheticUiSurface(cleanReceipt, W, H);
    expect(cleanRes.checked).toBe(true);
    expect(cleanRes.flagged).toBe(false);

    // 2. Synthetic neural VAE-decoded receipt (subtle +/-3 per-channel RGB speckle on white card) -> FLAGGED
    const vaeReceipt = new Uint8ClampedArray(cleanReceipt);
    for (let i = 0; i < W * H; i++) {
      const p = i * 4;
      const h1 = ((i * 2654435761) >>> 24) % 7;
      const h2 = (((i + 17) * 2246822519) >>> 24) % 7;
      const h3 = (((i + 53) * 3266489917) >>> 24) % 7;
      vaeReceipt[p] = Math.min(255, Math.max(244, 251 + h1 - 3));
      vaeReceipt[p + 1] = Math.min(255, Math.max(244, 251 + h2 - 3));
      vaeReceipt[p + 2] = Math.min(255, Math.max(244, 251 + h3 - 3));
    }
    const vaeRes = analyzeSyntheticUiSurface(vaeReceipt, W, H);
    expect(vaeRes.checked).toBe(true);
    expect(vaeRes.flagged).toBe(true);
    expect(vaeRes.noisyBlockRatio).toBeGreaterThan(0.6);

    // 3. JPEG 4:2:0 chroma-averaged AI receipt (pure luminance VAE micro-grain, near-zero chroma jitter) -> STILL FLAGGED
    const jpeg420Ai = new Uint8ClampedArray(cleanReceipt);
    for (let i = 0; i < W * H; i++) {
      const p = i * 4;
      const lum = 251 + ((((i * 2654435761) >>> 24) % 5) - 2);
      jpeg420Ai[p] = lum;
      jpeg420Ai[p + 1] = lum;
      jpeg420Ai[p + 2] = lum;
    }
    const jpeg420Res = analyzeSyntheticUiSurface(jpeg420Ai, W, H);
    expect(jpeg420Res.checked).toBe(true);
    expect(jpeg420Res.flagged).toBe(true);
    expect(jpeg420Res.meanHighPass).toBeGreaterThanOrEqual(0.65);

    // 4. Same noisy pixels with physical camera EXIF present (real photo of paper receipt) -> skipped / NOT flagged
    const cameraRes = analyzeSyntheticUiSurface(vaeReceipt, W, H, {
      hasCameraExif: true,
    });
    expect(cameraRes.flagged).toBe(false);

    // 5. EXIF-stripped camera photo with directional optical lighting falloff -> skipped / NOT flagged
    const litPhoto = new Uint8ClampedArray(W * H * 4);
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const shade = Math.round(252 - (y / H) * 34 - (x / W) * 16);
        const p = (y * W + x) * 4;
        const jitter = ((((y * W + x) * 2654435761) >>> 24) % 3) - 1;
        const v = Math.max(190, Math.min(255, shade + jitter));
        litPhoto[p] = v;
        litPhoto[p + 1] = v;
        litPhoto[p + 2] = v;
        litPhoto[p + 3] = 255;
      }
    }
    expect(analyzeSyntheticUiSurface(litPhoto, W, H).flagged).toBe(false);

    // 6. Messenger-compressed AI receipt: 0 intra-block 1px noise, ONLY subtle 8x8 2D non-monotonic
    // block-DC mottling (253/254/255 alternating across 8x8 blocks) -> FLAGGED as dc-mottling!
    const mottleAi = makeSolidRgba(W, H, 254, 254, 254);
    for (let by = 0; by < H / 8; by++) {
      for (let bx = 0; bx < W / 8; bx++) {
        const hash = (((bx * 374761393 + by * 668265263) >>> 24) % 3) - 1; // -1, 0, +1 per 8x8 block
        const val = 254 + hash;
        paintRect(mottleAi, W, bx * 8, by * 8, 8, 8, val, val, val);
      }
    }
    const mottleRes = analyzeSyntheticUiSurface(mottleAi, W, H);
    expect(mottleRes.checked).toBe(true);
    expect(mottleRes.flagged).toBe(true);
    expect(mottleRes.detectionMode).toBe("dc-mottling");
    expect(mottleRes.mottledBlockRatio).toBeGreaterThan(0.2);

    // Verify upgraded dual-scale Noise lens visually surfaces 2D VAE block-DC mottling
    const mottleNoise = computeNoiseScalar(mottleAi, W, H);
    const cleanNoise = computeNoiseScalar(cleanReceipt, W, H);
    let mottleEnergy = 0;
    let cleanEnergy = 0;
    for (let i = 0; i < W * H; i++) {
      mottleEnergy += mottleNoise[i];
      cleanEnergy += cleanNoise[i];
    }
    expect(mottleEnergy / (W * H)).toBeGreaterThan(15);
    expect(cleanEnergy / (W * H)).toBeLessThan(1);

    // 7. Monotonic diagonal CSS gradient background + pure white card -> NOT flagged
    const diagGrad = new Uint8ClampedArray(W * H * 4);
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const t = 0.5 * (x / W) + 0.5 * (y / H);
        const p = (y * W + x) * 4;
        diagGrad[p] = Math.round(20 + t * 60);
        diagGrad[p + 1] = Math.round(90 + t * 80);
        diagGrad[p + 2] = Math.round(210 + t * 40);
        diagGrad[p + 3] = 255;
      }
    }
    paintRect(diagGrad, W, 24, 32, W - 48, H - 64, 255, 255, 255);
    expect(analyzeSyntheticUiSurface(diagGrad, W, H).flagged).toBe(false);
  });

  it("Cover-Up X-Ray catches a subtle #FDFDFD Canva patch dragged all the way to the right card edge", () => {
    const W = 240;
    const H = 360;
    // Outer GCash blue frame (#0057E4)
    const img = makeSolidRgba(W, H, 0, 87, 228);
    // White card (#FFFFFF) from x=16..223, y=24..200 + lower off-white stub (#F5F8FF) y=200..320
    paintRect(img, W, 16, 24, 208, 176, 255, 255, 255);
    paintRect(img, W, 16, 200, 208, 120, 245, 248, 255);

    // Canva scammer drags a #FDFDFD (253,253,253) cover-up box from x=130 all the way to x=223 (card right edge!)
    paintRect(img, W, 130, 118, 94, 48, 253, 253, 253);

    const scalar = computeCoverUpScalar(img, W, H);
    // Patch interior must glow solidly without row-to-row zebra canceling
    expect(scalar[130 * W + 170]).toBeGreaterThan(100);
    expect(scalar[145 * W + 190]).toBeGreaterThan(100);
    // Untouched left card side and untouched lower off-white stub must remain 0
    expect(scalar[135 * W + 40]).toBe(0);
    expect(scalar[250 * W + 120]).toBe(0);

    const pins = detectHotspots(scalar, W, H, "coverup", {
      zThreshold: 2.75,
      minTileEnergy: 64,
    });
    expect(pins.length).toBeGreaterThanOrEqual(1);
    expect(pins[0].cx).toBeGreaterThan(0.5);
    expect(pins[0].cy).toBeGreaterThan(0.28);
    expect(pins[0].cy).toBeLessThan(0.52);
  });

  it("detectTextSpliceHotspots catches #FFFFFF-on-#FFFFFF ink mismatches and JPEG halo splices while ignoring gray-label UIs", () => {
    const W = 400;
    const H = 600;

    // 1. Authentic uniform GCash navy ink row (#0A2757 left & right) -> CLEAN
    const clean = makeSolidRgba(W, H, 255, 255, 255);
    for (let dx = 0; dx < 90; dx += 18) {
      paintRect(clean, W, 42 + dx, 210, 10, 22, 10, 39, 87);
      paintRect(clean, W, 270 + dx, 210, 10, 22, 10, 39, 87);
    }
    expect(detectTextSpliceHotspots(clean, W, H, { isNonJpeg: true })).toEqual([]);

    // 2. Authentic gray-label (#6B7280) + dark-value (#0F172A) Maya/BPI row -> CLEAN
    const grayLabel = makeSolidRgba(W, H, 255, 255, 255);
    for (let dx = 0; dx < 90; dx += 18) {
      paintRect(grayLabel, W, 42 + dx, 210, 10, 22, 107, 114, 128);
      paintRect(grayLabel, W, 270 + dx, 210, 10, 22, 15, 23, 42);
    }
    expect(detectTextSpliceHotspots(grayLabel, W, H, { isNonJpeg: true })).toEqual([]);

    // 3. Forged #FFFFFF cover-up + #000000 typed amount on GCash navy row -> Ink color mismatch
    const wrongInk = makeSolidRgba(W, H, 255, 255, 255);
    for (let dx = 0; dx < 90; dx += 18) {
      paintRect(wrongInk, W, 42 + dx, 210, 10, 22, 10, 39, 87);
      paintRect(wrongInk, W, 270 + dx, 210, 10, 22, 0, 0, 0);
    }
    const inkPins = detectTextSpliceHotspots(wrongInk, W, H, { isNonJpeg: true });
    expect(inkPins.length).toBe(1);
    expect(inkPins[0].label).toBe("Ink color mismatch");

    // 4. Forged #FFFFFF cover-up + exact-ink JPEG digits carrying chroma ringing halo on PNG -> Text halo splice
    const haloSplice = new Uint8ClampedArray(clean);
    // Paint subtle near-white JPEG Cb/Cr ringing halo (255,255,250) around right-side digits ONLY
    paintRect(haloSplice, W, 262, 204, 112, 34, 255, 255, 250);
    for (let dx = 0; dx < 90; dx += 18) {
      paintRect(haloSplice, W, 270 + dx, 210, 10, 22, 10, 39, 87);
    }
    const haloPins = detectTextSpliceHotspots(haloSplice, W, H, { isNonJpeg: true });
    expect(haloPins.length).toBe(1);
    expect(haloPins[0].label).toBe("Text halo splice");
  });

  it("detectCardOverflowHotspots catches broken AI/SVG card edge overflows while staying clean on clipped cards", () => {
    const W = 400;
    const H = 560;
    const clean = makeSolidRgba(W, H, 11, 79, 209); // blue frame
    paintRect(clean, W, 32, 80, 336, 400, 255, 255, 255); // clipped white card [32..367]
    expect(detectCardOverflowHotspots(clean, W, H)).toEqual([]);

    // Sawtooth glitch spilling 26px outside right card edge [368..393] across 14 rows
    const broken = new Uint8ClampedArray(clean);
    paintRect(broken, W, 366, 466, 28, 14, 255, 255, 255);
    const pins = detectCardOverflowHotspots(broken, W, H);
    expect(pins.length).toBe(1);
    expect(pins[0].label).toBe("Card edge overflow");
    expect(pins[0].cx).toBeGreaterThan(0.85);
  });

  it("renderScalarToRgba scales output pixels with gain", () => {
    const scalar = new Float32Array([0, 40, 200]);
    const low = renderScalarToRgba(scalar, 10, "ela");
    const high = renderScalarToRgba(scalar, 40, "ela");
    expect(low.length).toBe(12);
    // At higher gain, pixel index 1 (scalar=40) should shift toward warmer/brighter LUT colors
    expect(high[4] + high[5] + high[6]).not.toBe(low[4] + low[5] + low[6]);
  });

  it("red-team: textForensics ignores BDO/BPI brand-accent values and Q72 4:2:0 thin-vs-bold desaturation, while catching off-white lower-card splices", () => {
    const W = 400;
    const H = 640;

    // 1. Authentic BDO/BPI receipt: neutral charcoal label (#111827) + vivid dark brand blue (#0033A0) -> CLEAN
    const bdoAccent = makeSolidRgba(W, H, 255, 255, 255);
    for (let dx = 0; dx < 90; dx += 18) {
      paintRect(bdoAccent, W, 42 + dx, 240, 10, 22, 17, 24, 39);
      paintRect(bdoAccent, W, 270 + dx, 240, 10, 22, 0, 51, 160);
    }
    expect(detectTextSpliceHotspots(bdoAccent, W, H, { isNonJpeg: true })).toEqual([]);

    // 2. Heavily recompressed chat JPEG (Q72) where thin label desaturated toward gray vs thick bold navy total -> CLEAN
    const tripleJpeg = makeSolidRgba(W, H, 255, 255, 255);
    for (let dx = 0; dx < 90; dx += 18) {
      paintRect(tripleJpeg, W, 42 + dx, 240, 8, 16, 36, 42, 54);
      paintRect(tripleJpeg, W, 260 + dx, 234, 12, 28, 10, 39, 87);
    }
    expect(
      detectTextSpliceHotspots(tripleJpeg, W, H, {
        isNonJpeg: false,
        jpegEstimatedQuality: 72,
      })
    ).toEqual([]);
    // Even at Q79, same-hue thin-vs-bold 4:2:0 attenuation must stay clean
    expect(
      detectTextSpliceHotspots(tripleJpeg, W, H, {
        isNonJpeg: false,
        jpegEstimatedQuality: 79,
      })
    ).toEqual([]);

    // 3. Messenger-compressed Q79 same-hue brighter-navy splice (e.g. Canva/pasted #102B58 vs native #0C1D35) -> CAUGHT
    const W920 = 920;
    const H1200 = 1200;
    const q79ShadeSplice = makeSolidRgba(W920, H1200, 255, 255, 255);
    for (let dx = 0; dx < 220; dx += 36) {
      paintRect(q79ShadeSplice, W920, 80 + dx, 480, 18, 25, 12, 29, 53);
      paintRect(q79ShadeSplice, W920, 600 + dx, 470, 22, 45, 16, 43, 88);
    }
    const q79Pins = detectTextSpliceHotspots(q79ShadeSplice, W920, H1200, {
      isNonJpeg: false,
      jpegEstimatedQuality: 79,
    });
    expect(q79Pins.length).toBe(1);
    expect(q79Pins[0].label).toBe("Ink color mismatch");

    // 4. Off-white bank card (#F5F8FF) with lower-card Total at y=68% spliced in pure black over navy -> CAUGHT
    const offWhiteSplice = makeSolidRgba(W, H, 245, 248, 255);
    for (let dx = 0; dx < 90; dx += 18) {
      paintRect(offWhiteSplice, W, 42 + dx, 430, 10, 22, 10, 39, 87);
      paintRect(offWhiteSplice, W, 270 + dx, 430, 10, 22, 0, 0, 0);
    }
    const offWhitePins = detectTextSpliceHotspots(offWhiteSplice, W, H, { isNonJpeg: true });
    expect(offWhitePins.length).toBe(1);
    expect(offWhitePins[0].label).toBe("Ink color mismatch");
  });

  it("red-team: cardGeometry ignores full-width sticky white bottom footer bars", () => {
    const W = 400;
    const H = 640;
    const withStickyFooter = makeSolidRgba(W, H, 0, 51, 160); // brand blue outer frame
    paintRect(withStickyFooter, W, 32, 90, 336, 420, 255, 255, 255); // inset white card [32..367]
    paintRect(withStickyFooter, W, 0, 530, W, 110, 255, 255, 255); // full-width sticky white bottom bar
    expect(detectCardOverflowHotspots(withStickyFooter, W, H)).toEqual([]);
  });

  it("red-team: syntheticUi rejects EXIF-stripped camera photos of Dark Mode screens with optical shading", () => {
    const W = 240;
    const H = 320;
    const darkPhoto = new Uint8ClampedArray(W * H * 4);
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        // Real camera photo of dark screen: gentle optical illumination falloff + sensor noise
        const shade = Math.round(38 - (y / H) * 18 - (x / W) * 10);
        const jitter = ((((y * W + x) * 2654435761) >>> 24) % 5) - 2;
        const v = Math.max(8, Math.min(54, shade + jitter));
        const p = (y * W + x) * 4;
        darkPhoto[p] = v;
        darkPhoto[p + 1] = v;
        darkPhoto[p + 2] = v;
        darkPhoto[p + 3] = 255;
      }
    }
    expect(analyzeSyntheticUiSurface(darkPhoto, W, H).flagged).toBe(false);
  });
});
