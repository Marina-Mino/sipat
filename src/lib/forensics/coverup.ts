/**
 * Cover-Up X-Ray (Row-Relative — Immune to Legitimate Two-Tone E-Wallet Cards):
 * Real GCash/Maya receipts often feature a pure white top section and a subtle
 * full-width tinted Ref No. / receipt stub at the bottom. Comparing pixels
 * against a single global background falsely highlights the whole bottom half.
 *
 * Instead, this engine computes each horizontal row's dominant light card
 * background (`rowBgLuma[y]`, derived from the left & right light pixels of
 * that row) and magnifies ONLY localized near-background shade deviations
 * (1.8..10.5 levels off THAT row's background) — completely ignoring full-width
 * two-tone UI sections while lighting up localized scammer paint-over boxes.
 */
export function computeCoverUpScalar(
  rgba: Uint8ClampedArray,
  width: number,
  height: number
): Float32Array {
  const total = width * height;
  const luma = new Float32Array(total);
  const rowBgLuma = new Float32Array(height);
  const rowHasLightCard = new Uint8Array(height);
  const hist = new Uint32Array(256);
  const edgeHist = new Uint32Array(256);

  for (let y = 0; y < height; y++) {
    hist.fill(0, 228, 256);
    edgeHist.fill(0, 228, 256);
    const rowOff = y * width;
    let lightCount = 0;
    let firstLightX = -1;
    let lastLightX = -1;

    for (let x = 0; x < width; x++) {
      const p = (rowOff + x) * 4;
      const lum = 0.299 * rgba[p] + 0.587 * rgba[p + 1] + 0.114 * rgba[p + 2];
      luma[rowOff + x] = lum;

      if (lum >= 228) {
        const bin = lum >= 255 ? 255 : (lum + 0.5) | 0;
        hist[bin]++;
        lightCount++;
        if (firstLightX === -1) firstLightX = x;
        lastLightX = x;
      }
    }

    const cardSpan = firstLightX !== -1 ? lastLightX - firstLightX + 1 : 0;
    if (lightCount > width * 0.16 && cardSpan > width * 0.25) {
      rowHasLightCard[y] = 1;
      // Sample ONLY the inset outer margins of the light card on this row:
      // - inset skips 3..6px of JPEG/anti-alias border ringing next to dark/blue bezels
      // - 4.5% band stays outside wide centered cover-up boxes (e.g., forged amounts/headlines)
      // - on full-width two-tone receipt strips (e.g., GCash Ref No. footer), both margins
      //   match the strip's exact background luminance so deltaRowBg = 0!
      const inset = Math.max(3, Math.floor(cardSpan * 0.006));
      const band = Math.max(8, Math.floor(cardSpan * 0.045));
      const leftStart = firstLightX + inset;
      const leftEnd = Math.min(lastLightX, leftStart + band);
      const rightEnd = lastLightX - inset;
      const rightStart = Math.max(firstLightX, rightEnd - band);

      let edgeCount = 0;
      for (let x = leftStart; x <= leftEnd; x++) {
        const lum = luma[rowOff + x];
        if (lum >= 228) {
          edgeHist[lum >= 255 ? 255 : (lum + 0.5) | 0]++;
          edgeCount++;
        }
      }
      for (let x = Math.max(rightStart, leftEnd + 1); x <= rightEnd; x++) {
        const lum = luma[rowOff + x];
        if (lum >= 228) {
          edgeHist[lum >= 255 ? 255 : (lum + 0.5) | 0]++;
          edgeCount++;
        }
      }

      // Compute 3-bin smoothed mode (robust to JPEG +/-1 quantization spread & minor overlap)
      const activeHist = edgeCount >= 12 ? edgeHist : hist;
      let bestBin = 255;
      let bestScore = -1;
      for (let b = 228; b <= 255; b++) {
        const s =
          (b > 228 ? activeHist[b - 1] : 0) +
          activeHist[b] * 2 +
          (b < 255 ? activeHist[b + 1] : 0);
        if (s > bestScore) {
          bestScore = s;
          bestBin = b;
        }
      }
      // Sub-integer weighted centroid around peak bin
      let wSum = 0;
      let vSum = 0;
      for (let b = Math.max(228, bestBin - 1); b <= Math.min(255, bestBin + 1); b++) {
        wSum += activeHist[b];
        vSum += activeHist[b] * b;
      }
      rowBgLuma[y] = wSum > 0 ? vSum / wSum : bestBin;
    } else {
      rowBgLuma[y] = 255;
    }
  }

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
    const hasCard = rowHasLightCard[y] === 1;
    const bgRef = rowBgLuma[y];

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
      const p4 = idx * 4;
      const rCh = rgba[p4];
      const gCh = rgba[p4 + 1];
      const bCh = rgba[p4 + 2];
      const chromaSpread =
        Math.max(rCh, gCh, bCh) - Math.min(rCh, gCh, bCh);

      let coverSignal = 0;
      if (hasCard && px >= 232 && chromaSpread <= 9) {
        const deltaRowBg = Math.abs(px - bgRef);
        // Subtle localized neutral paint-over band relative to THIS row's card background
        // (ignores tinted UI pills like pale blue #EEF5FF / mint #ECFDF5 where chromaSpread > 9)
        if (deltaRowBg >= 1.8 && deltaRowBg <= 9.5) {
          const smoothWeight = localContrast < 8 ? 1.0 : 0.45;
          coverSignal = Math.min(255, (deltaRowBg * 30 + 58) * smoothWeight);
        }
      }

      // Faint micro-edge highlight catches subtle painted rectangle borders
      const edgeSignal =
        localContrast >= 0.9 && localContrast <= 8.5 && px >= 232
          ? localContrast * 14
          : Math.min(44, localContrast * 0.22);

      out[idx] = Math.min(255, Math.max(coverSignal, edgeSignal * 0.8));
    }
  }

  return out;
}
