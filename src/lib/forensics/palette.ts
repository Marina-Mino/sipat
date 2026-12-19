import type { LensId } from "./types";

type ColorStop = [number, number, number, number]; // [t in 0..1, r, g, b]

function buildLut(stops: ColorStop[]): Uint8Array {
  const lut = new Uint8Array(256 * 3);
  for (let i = 0; i < 256; i++) {
    const t = i / 255;
    let s0 = stops[0];
    let s1 = stops[stops.length - 1];
    for (let k = 0; k < stops.length - 1; k++) {
      if (t >= stops[k][0] && t <= stops[k + 1][0]) {
        s0 = stops[k];
        s1 = stops[k + 1];
        break;
      }
    }
    const span = s1[0] - s0[0] || 1;
    const f = Math.min(1, Math.max(0, (t - s0[0]) / span));
    lut[i * 3] = Math.round(s0[1] + (s1[1] - s0[1]) * f);
    lut[i * 3 + 1] = Math.round(s0[2] + (s1[2] - s0[2]) * f);
    lut[i * 3 + 2] = Math.round(s0[3] + (s1[3] - s0[3]) * f);
  }
  return lut;
}

/**
 * Darkroom perceptual palettes calibrated for matte obsidian contrast:
 * untouched areas remain deep indigo/obsidian; localized anomalies burn amber -> crimson.
 */
const LUTS: Record<LensId, Uint8Array> = {
  ela: buildLut([
    [0.0, 9, 12, 34], // deep midnight navy
    [0.2, 20, 29, 92], // indigo floor
    [0.45, 36, 98, 198], // steel cobalt
    [0.7, 245, 158, 11], // amber
    [0.88, 244, 63, 94], // surgical crimson
    [1.0, 255, 241, 242], // hot peak
  ]),
  coverup: buildLut([
    [0.0, 8, 10, 18], // darkroom slate
    [0.22, 22, 34, 58], // cool navy
    [0.48, 56, 189, 248], // forensic cyan
    [0.74, 245, 158, 11], // amber warning
    [0.9, 244, 63, 94], // crimson box reveal
    [1.0, 255, 245, 245], // crisp highlight
  ]),
  noise: buildLut([
    [0.0, 8, 10, 15],
    [0.3, 38, 48, 66],
    [0.62, 148, 163, 184],
    [0.84, 245, 158, 11],
    [1.0, 244, 63, 94],
  ]),
  chroma: buildLut([
    [0.0, 8, 12, 24],
    [0.28, 15, 92, 108],
    [0.56, 56, 189, 248],
    [0.8, 245, 158, 11],
    [1.0, 244, 63, 94],
  ]),
};

/**
 * Maps a cached raw scalar intensity map [0..255+] through the lens palette at
 * the requested gain multiplier. Runs in <15ms for smooth Gain slider scrubbing.
 */
export function renderScalarToRgba(
  scalar: Float32Array,
  gain: number,
  lens: LensId
): Uint8ClampedArray {
  const lut = LUTS[lens];
  const out = new Uint8ClampedArray(scalar.length * 4);
  const scale = gain / 20; // gain=20 is 1.0x baseline calibrated output

  for (let i = 0; i < scalar.length; i++) {
    const raw = scalar[i] * scale;
    const idx = raw <= 0 ? 0 : raw >= 255 ? 255 : (raw + 0.5) | 0;
    const lutOff = idx * 3;
    const p = i * 4;
    out[p] = lut[lutOff];
    out[p + 1] = lut[lutOff + 1];
    out[p + 2] = lut[lutOff + 2];
    out[p + 3] = 255;
  }

  return out;
}
