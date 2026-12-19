/**
 * Cover-Up X-Ray (Row-Relative, Dual-Polarity Light + Dark Mode):
 * Real GCash/Maya receipts often feature two-tone horizontal bands (e.g., pure
 * white top + subtly tinted Ref No. stub) or neutral dark-mode cards (#121212–#242424).
 *
 * Instead of comparing against one global background, this engine computes each
 * row's dominant card background from inset outer margins (3-bin smoothed mode)
 * for BOTH light cards (lum >= 228) and neutral dark-mode cards (lum <= 50,
 * chromaSpread <= 14), magnifying ONLY localized neutral paint-over boxes while
 * ignoring full-width two-tone sections and tinted UI pills.
 */
function smoothedModeInRange(
  hist: Uint32Array,
  minBin: number,
  maxBin: number
): number {
  let bestBin = minBin;
  let bestScore = -1;
  for (let b = minBin; b <= maxBin; b++) {
    const s =
      (b > minBin ? hist[b - 1] : 0) +
      hist[b] * 2 +
      (b < maxBin ? hist[b + 1] : 0);
    if (s > bestScore) {
      bestScore = s;
      bestBin = b;
    }
  }
  let wSum = 0;
  let vSum = 0;
  for (
    let b = Math.max(minBin, bestBin - 1);
    b <= Math.min(maxBin, bestBin + 1);
    b++
  ) {
    wSum += hist[b];
    vSum += hist[b] * b;
  }
  return wSum > 0 ? vSum / wSum : bestBin;
}

export function computeCoverUpScalar(
  rgba: Uint8ClampedArray,
  width: number,
  height: number
): Float32Array {
  const total = width * height;
  const luma = new Float32Array(total);
  const spread = new Uint8Array(total);
  const rowBgLuma = new Float32Array(height);
  // 0 = none, 1 = light card row, 2 = neutral dark-mode card row
  const rowCardMode = new Uint8Array(height);
  const hist = new Uint32Array(256);
  const edgeHist = new Uint32Array(256);

  for (let y = 0; y < height; y++) {
    hist.fill(0, 228, 256);
    edgeHist.fill(0, 228, 256);
    hist.fill(0, 0, 56);
    edgeHist.fill(0, 0, 56);

    const rowOff = y * width;
    let lightCount = 0;
    let firstLightX = -1;
    let lastLightX = -1;

    let darkCount = 0;
    let firstDarkX = -1;
    let lastDarkX = -1;

    for (let x = 0; x < width; x++) {
      const idx = rowOff + x;
      const p = idx * 4;
      const rCh = rgba[p];
      const gCh = rgba[p + 1];
      const bCh = rgba[p + 2];
      const lum = 0.299 * rCh + 0.587 * gCh + 0.114 * bCh;
      const sp = Math.max(rCh, gCh, bCh) - Math.min(rCh, gCh, bCh);
      luma[idx] = lum;
      spread[idx] = sp;

      if (lum >= 228) {
        const bin = lum >= 255 ? 255 : (lum + 0.5) | 0;
        hist[bin]++;
        lightCount++;
        if (firstLightX === -1) firstLightX = x;
        lastLightX = x;
      } else if (lum <= 50 && sp <= 14) {
        const bin = lum <= 0 ? 0 : (lum + 0.5) | 0;
        hist[bin]++;
        darkCount++;
        if (firstDarkX === -1) firstDarkX = x;
        lastDarkX = x;
      }
    }

    const lightSpan = firstLightX !== -1 ? lastLightX - firstLightX + 1 : 0;
    const darkSpan = firstDarkX !== -1 ? lastDarkX - firstDarkX + 1 : 0;

    if (lightCount > width * 0.16 && lightSpan > width * 0.25) {
      rowCardMode[y] = 1;
      const inset = Math.max(3, Math.floor(lightSpan * 0.006));
      const band = Math.max(8, Math.floor(lightSpan * 0.045));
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

      rowBgLuma[y] = smoothedModeInRange(
        edgeCount >= 12 ? edgeHist : hist,
        228,
        255
      );
    } else if (darkCount > width * 0.24 && darkSpan > width * 0.35) {
      const inset = Math.max(3, Math.floor(darkSpan * 0.006));
      const band = Math.max(8, Math.floor(darkSpan * 0.045));
      const leftStart = firstDarkX + inset;
      const leftEnd = Math.min(lastDarkX, leftStart + band);
      const rightEnd = lastDarkX - inset;
      const rightStart = Math.max(firstDarkX, rightEnd - band);

      let edgeCount = 0;
      for (let x = leftStart; x <= leftEnd; x++) {
        const idx = rowOff + x;
        const lum = luma[idx];
        if (lum <= 50 && spread[idx] <= 14) {
          edgeHist[lum <= 0 ? 0 : (lum + 0.5) | 0]++;
          edgeCount++;
        }
      }
      for (let x = Math.max(rightStart, leftEnd + 1); x <= rightEnd; x++) {
        const idx = rowOff + x;
        const lum = luma[idx];
        if (lum <= 50 && spread[idx] <= 14) {
          edgeHist[lum <= 0 ? 0 : (lum + 0.5) | 0]++;
          edgeCount++;
        }
      }

      if (edgeCount >= 12) {
        rowCardMode[y] = 2;
        rowBgLuma[y] = smoothedModeInRange(edgeHist, 0, 50);
      } else {
        rowBgLuma[y] = 255;
      }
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
    const mode = rowCardMode[y];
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
      const chromaSpread = spread[idx];

      let coverSignal = 0;
      if (mode === 1 && px >= 232 && chromaSpread <= 9) {
        const deltaRowBg = Math.abs(px - bgRef);
        // Subtle localized neutral paint-over band on light receipts
        if (deltaRowBg >= 1.8 && deltaRowBg <= 9.5) {
          const smoothWeight = localContrast < 8 ? 1.0 : 0.45;
          coverSignal = Math.min(255, (deltaRowBg * 30 + 58) * smoothWeight);
        }
      } else if (mode === 2 && px <= 56 && chromaSpread <= 12) {
        const deltaRowBg = Math.abs(px - bgRef);
        // Subtle localized charcoal paint-over patch on Dark Mode receipts (Maya/X/FB dark)
        if (deltaRowBg >= 2.2 && deltaRowBg <= 11.5) {
          const smoothWeight = localContrast < 8 ? 1.0 : 0.45;
          coverSignal = Math.min(255, (deltaRowBg * 26 + 52) * smoothWeight);
        }
      }

      // Faint micro-edge highlight catches subtle painted rectangle borders
      const edgeSignal =
        localContrast >= 0.9 &&
        localContrast <= 8.5 &&
        ((mode === 1 && px >= 232) || (mode === 2 && px <= 56))
          ? localContrast * 14
          : Math.min(44, localContrast * 0.22);

      out[idx] = Math.min(255, Math.max(coverSignal, edgeSignal * 0.8));
    }
  }

  return out;
}
