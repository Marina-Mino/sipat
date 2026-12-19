/**
 * Cover-Up X-Ray (Works on BOTH lossless PNG and JPEG):
 * Exposes near-invisible paint-over rectangles (e.g., #F8F9FC brushed over #FFFFFF
 * or flat digital white painted over JPEG-ringed card backgrounds) by:
 * 1. Detecting the dominant light card background luminance (bgLuma).
 * 2. Magnifying ONLY subtle near-background luminance shifts (1.8..10.5 levels from
 *    bgLuma) — the range invisible to human eyes — while ignoring intentional visible
 *    gray UI surfaces (deltaBg >= 12).
 * 3. Combining with a fast O(1) integral-image 7x7 local edge contrast pass to outline
 *    sharp pasted cover-up box borders.
 */
export function computeCoverUpScalar(
  rgba: Uint8ClampedArray,
  width: number,
  height: number
): Float32Array {
  const total = width * height;
  const luma = new Float32Array(total);
  const lightHist = new Uint32Array(256);

  for (let i = 0; i < total; i++) {
    const p = i * 4;
    const y = 0.299 * rgba[p] + 0.587 * rgba[p + 1] + 0.114 * rgba[p + 2];
    luma[i] = y;
    const bin = y >= 255 ? 255 : y <= 0 ? 0 : (y + 0.5) | 0;
    if (bin >= 230) {
      lightHist[bin]++;
    }
  }

  // Dominant light card surface luminance (e.g., receipt white = 255)
  let bgLuma = 255;
  let maxCount = 0;
  for (let b = 230; b <= 255; b++) {
    if (lightHist[b] > maxCount) {
      maxCount = lightHist[b];
      bgLuma = b;
    }
  }
  const hasLightSurface = maxCount > total * 0.1;

  // Build summed-area table (integral image) for fast O(1) 7x7 local mean
  const stride = width + 1;
  const integral = new Float64Array(stride * (height + 1));
  for (let y = 0; y < height; y++) {
    let rowSum = 0;
    const rowOff = y * width;
    const curRow = (y + 1) * stride;
    const prevRow = y * stride;
    for (let x = 0; x < width; x++) {
      rowSum += luma[rowOff + x];
      integral[curRow + x + 1] = integral[prevRow + x + 1] + rowSum;
    }
  }

  const out = new Float32Array(total);
  const r = 3; // 7x7 window

  for (let y = 0; y < height; y++) {
    const y0 = y - r < 0 ? 0 : y - r;
    const y1 = y + r >= height ? height - 1 : y + r;
    const row0 = y0 * stride;
    const row1 = (y1 + 1) * stride;

    for (let x = 0; x < width; x++) {
      const idx = y * width + x;
      const x0 = x - r < 0 ? 0 : x - r;
      const x1 = x + r >= width ? width - 1 : x + r;
      const area = (x1 - x0 + 1) * (y1 - y0 + 1);
      const localMean =
        (integral[row1 + x1 + 1] -
          integral[row0 + x1 + 1] -
          integral[row1 + x0] +
          integral[row0 + x0]) /
        area;

      const px = luma[idx];
      const localContrast = Math.abs(px - localMean);

      let coverSignal = 0;
      if (hasLightSurface && px >= 235) {
        const deltaBg = Math.abs(px - bgLuma);
        // Subtle near-white paint-over band (visually invisible: 1.8..10.5 levels off white)
        if (deltaBg >= 1.8 && deltaBg <= 10.5) {
          const smoothWeight = localContrast < 8 ? 1.0 : 0.45;
          coverSignal = Math.min(255, (deltaBg * 30 + 60) * smoothWeight);
        }
      }

      // Faint micro-edge highlight catches subtle painted rectangle borders without firing on bold UI bars
      const edgeSignal =
        localContrast >= 0.8 && localContrast <= 8.5 && px >= 232
          ? localContrast * 16
          : Math.min(48, localContrast * 0.25);

      out[idx] = Math.min(255, Math.max(coverSignal, edgeSignal * 0.85));
    }
  }

  return out;
}
