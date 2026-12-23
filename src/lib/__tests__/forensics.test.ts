import { describe, expect, it } from "vitest";
import { computeChromaEdgeScalar } from "../forensics/chroma";
import { computeCoverUpScalar } from "../forensics/coverup";
import { computeElaScalar } from "../forensics/ela";
import { detectHotspots } from "../forensics/hotspots";
import { computeNoiseScalar } from "../forensics/noise";
import { renderScalarToRgba } from "../forensics/palette";
import { analyzeSyntheticUiSurface } from "../forensics/syntheticUi";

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

    // 5. EXIF-stripped camera photo with vertical optical lighting falloff (253 at top -> 235 at bottom) -> skipped / NOT flagged
    const litPhoto = new Uint8ClampedArray(W * H * 4);
    for (let y = 0; y < H; y++) {
      const shade = Math.round(254 - (y / H) * 20);
      for (let x = 0; x < W; x++) {
        const p = (y * W + x) * 4;
        const jitter = ((((y * W + x) * 2654435761) >>> 24) % 3) - 1;
        const v = Math.max(234, Math.min(255, shade + jitter));
        litPhoto[p] = v;
        litPhoto[p + 1] = v;
        litPhoto[p + 2] = v;
        litPhoto[p + 3] = 255;
      }
    }
    // Verify high-gradient optical photo is never misclassified as synthetic UI
    expect(analyzeSyntheticUiSurface(litPhoto, W, H).flagged).toBe(false);
  });

  it("renderScalarToRgba scales output pixels with gain", () => {
    const scalar = new Float32Array([0, 40, 200]);
    const low = renderScalarToRgba(scalar, 10, "ela");
    const high = renderScalarToRgba(scalar, 40, "ela");
    expect(low.length).toBe(12);
    // At higher gain, pixel index 1 (scalar=40) should shift toward warmer/brighter LUT colors
    expect(high[4] + high[5] + high[6]).not.toBe(low[4] + low[5] + low[6]);
  });
});
