import { describe, expect, it } from "vitest";
import { computeChromaEdgeScalar } from "../forensics/chroma";
import { computeCoverUpScalar } from "../forensics/coverup";
import { computeElaScalar } from "../forensics/ela";
import { detectHotspots } from "../forensics/hotspots";
import { computeNoiseScalar } from "../forensics/noise";
import { renderScalarToRgba } from "../forensics/palette";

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

  it("renderScalarToRgba scales output pixels with gain", () => {
    const scalar = new Float32Array([0, 40, 200]);
    const low = renderScalarToRgba(scalar, 10, "ela");
    const high = renderScalarToRgba(scalar, 40, "ela");
    expect(low.length).toBe(12);
    // At higher gain, pixel index 1 (scalar=40) should shift toward warmer/brighter LUT colors
    expect(high[4] + high[5] + high[6]).not.toBe(low[4] + low[5] + low[6]);
  });
});
