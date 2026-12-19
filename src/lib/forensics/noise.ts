/**
 * Noise Floor (3x3 High-Pass Laplacian Residual):
 * Isolates high-frequency grain and compression artifacts across the image.
 * Spliced or re-compressed areas exhibit a visibly different noise floor than
 * untouched regions.
 */
export function computeNoiseScalar(
  rgba: Uint8ClampedArray,
  width: number,
  height: number
): Float32Array {
  const total = width * height;
  const luma = new Float32Array(total);
  for (let i = 0; i < total; i++) {
    const p = i * 4;
    luma[i] = 0.299 * rgba[p] + 0.587 * rgba[p + 1] + 0.114 * rgba[p + 2];
  }

  const out = new Float32Array(total);

  for (let y = 1; y < height - 1; y++) {
    const row = y * width;
    const up = row - width;
    const down = row + width;

    for (let x = 1; x < width - 1; x++) {
      const c = luma[row + x];
      const lap =
        8 * c -
        (luma[up + x - 1] +
          luma[up + x] +
          luma[up + x + 1] +
          luma[row + x - 1] +
          luma[row + x + 1] +
          luma[down + x - 1] +
          luma[down + x] +
          luma[down + x + 1]);

      // Amplify micro-noise residual while capping strong text edges cleanly
      const mag = Math.abs(lap) / 4;
      out[row + x] = Math.min(255, mag * 9.5);
    }
  }

  return out;
}
