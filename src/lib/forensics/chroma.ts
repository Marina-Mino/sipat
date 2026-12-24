/**
 * Chroma & Edge Diff (YCbCr Chrominance Deviation + 3x3 Sobel Edge Magnitude):
 * Exposes mismatched subpixel font anti-aliasing halos and subtle tint shifts
 * between native mobile OS text rendering and image-editor overlays.
 */
export function computeChromaEdgeScalar(
  rgba: Uint8ClampedArray,
  width: number,
  height: number
): Float32Array {
  const total = width * height;
  const luma = new Float32Array(total);
  const chroma = new Float32Array(total);

  for (let i = 0; i < total; i++) {
    const p = i * 4;
    const r = rgba[p];
    const g = rgba[p + 1];
    const b = rgba[p + 2];
    luma[i] = 0.299 * r + 0.587 * g + 0.114 * b;
    const cb = -0.168736 * r - 0.331264 * g + 0.5 * b;
    const cr = 0.5 * r - 0.418688 * g - 0.081312 * b;
    const mag = Math.sqrt(cb * cb + cr * cr);
    chroma[i] = mag < 1e-4 ? 0 : mag;
  }

  const out = new Float32Array(total);

  for (let y = 1; y < height - 1; y++) {
    const row = y * width;
    const up = row - width;
    const down = row + width;
    for (let x = 1; x < width - 1; x++) {
      // Sobel on luminance
      const gx =
        -luma[up + x - 1] +
        luma[up + x + 1] -
        2 * luma[row + x - 1] +
        2 * luma[row + x + 1] -
        luma[down + x - 1] +
        luma[down + x + 1];
      const gy =
        -luma[up + x - 1] -
        2 * luma[up + x] -
        luma[up + x + 1] +
        luma[down + x - 1] +
        2 * luma[down + x] +
        luma[down + x + 1];
      const edge = Math.sqrt(gx * gx + gy * gy) * 0.18;

      // Local chrominance jump reveals color fringes around edited text
      const cCenter = chroma[row + x];
      const cAvg =
        (chroma[up + x] +
          chroma[down + x] +
          chroma[row + x - 1] +
          chroma[row + x + 1]) *
        0.25;
      const chromaDiff = Math.abs(cCenter - cAvg) * 10;

      // Amplify localized near-white JPEG Cb/Cr ringing halos (ignoring uniform tinted card stubs like #F5F8FF)
      const p = (row + x) * 4;
      const lVal = luma[row + x];
      let ringingBoost = 0;
      if (lVal >= 234 && Math.abs(cCenter - cAvg) >= 0.45) {
        const r = rgba[p];
        const g = rgba[p + 1];
        const b = rgba[p + 2];
        const sp = Math.max(r, g, b) - Math.min(r, g, b);
        if (sp >= 2) {
          ringingBoost = Math.min(205, sp * 30);
        }
      }

      out[row + x] = Math.min(
        255,
        Math.max(chromaDiff * 1.45 + cCenter * 1.15 + edge, ringingBoost)
      );
    }
  }

  return out;
}
