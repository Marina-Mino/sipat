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
    // Skip empty bins so a 0-count valley between two peaks (e.g. 253 and 255) never wins
    if (hist[b] === 0) continue;
    const s =
      (b > minBin ? hist[b - 1] : 0) +
      hist[b] * 2 +
      (b < maxBin ? hist[b + 1] : 0);
    if (s > bestScore) {
      bestScore = s;
      bestBin = b;
    }
  }
  if (bestScore < 0) return minBin;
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
  const rowSymmetric = new Uint8Array(height);
  const rowLeftMode = new Float32Array(height).fill(-1);
  const rowRightMode = new Float32Array(height).fill(-1);

  const hist = new Uint32Array(256);
  const leftHist = new Uint32Array(256);
  const rightHist = new Uint32Array(256);

  for (let y = 0; y < height; y++) {
    hist.fill(0, 228, 256);
    leftHist.fill(0, 228, 256);
    rightHist.fill(0, 228, 256);
    hist.fill(0, 0, 56);
    leftHist.fill(0, 0, 56);
    rightHist.fill(0, 0, 56);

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

      let leftCount = 0;
      for (let x = leftStart; x <= leftEnd; x++) {
        const lum = luma[rowOff + x];
        if (lum >= 228) {
          leftHist[lum >= 255 ? 255 : (lum + 0.5) | 0]++;
          leftCount++;
        }
      }
      let rightCount = 0;
      for (let x = Math.max(rightStart, leftEnd + 1); x <= rightEnd; x++) {
        const lum = luma[rowOff + x];
        if (lum >= 228) {
          rightHist[lum >= 255 ? 255 : (lum + 0.5) | 0]++;
          rightCount++;
        }
      }

      if (leftCount >= 6 && rightCount >= 6) {
        const lMode = smoothedModeInRange(leftHist, 228, 255);
        const rMode = smoothedModeInRange(rightHist, 228, 255);
        rowLeftMode[y] = lMode;
        rowRightMode[y] = rMode;
        if (Math.abs(lMode - rMode) <= 1.2) {
          rowSymmetric[y] = 1;
          rowBgLuma[y] = (lMode + rMode) * 0.5;
        } else {
          rowBgLuma[y] = smoothedModeInRange(hist, 228, 255);
        }
      } else if (leftCount >= 6) {
        const lMode = smoothedModeInRange(leftHist, 228, 255);
        rowLeftMode[y] = lMode;
        rowBgLuma[y] = lMode;
      } else if (rightCount >= 6) {
        const rMode = smoothedModeInRange(rightHist, 228, 255);
        rowRightMode[y] = rMode;
        rowBgLuma[y] = rMode;
      } else {
        rowBgLuma[y] = smoothedModeInRange(hist, 228, 255);
      }
    } else if (darkCount > width * 0.24 && darkSpan > width * 0.35) {
      const inset = Math.max(3, Math.floor(darkSpan * 0.006));
      const band = Math.max(8, Math.floor(darkSpan * 0.045));
      const leftStart = firstDarkX + inset;
      const leftEnd = Math.min(lastDarkX, leftStart + band);
      const rightEnd = lastDarkX - inset;
      const rightStart = Math.max(firstDarkX, rightEnd - band);

      let leftCount = 0;
      for (let x = leftStart; x <= leftEnd; x++) {
        const idx = rowOff + x;
        const lum = luma[idx];
        if (lum <= 50 && spread[idx] <= 14) {
          leftHist[lum <= 0 ? 0 : (lum + 0.5) | 0]++;
          leftCount++;
        }
      }
      let rightCount = 0;
      for (let x = Math.max(rightStart, leftEnd + 1); x <= rightEnd; x++) {
        const idx = rowOff + x;
        const lum = luma[idx];
        if (lum <= 50 && spread[idx] <= 14) {
          rightHist[lum <= 0 ? 0 : (lum + 0.5) | 0]++;
          rightCount++;
        }
      }

      if (leftCount >= 6 && rightCount >= 6) {
        rowCardMode[y] = 2;
        const lMode = smoothedModeInRange(leftHist, 0, 50);
        const rMode = smoothedModeInRange(rightHist, 0, 50);
        rowLeftMode[y] = lMode;
        rowRightMode[y] = rMode;
        if (Math.abs(lMode - rMode) <= 1.2) {
          rowSymmetric[y] = 1;
          rowBgLuma[y] = (lMode + rMode) * 0.5;
        } else {
          rowBgLuma[y] = smoothedModeInRange(hist, 0, 50);
        }
      } else if (leftCount + rightCount >= 12) {
        rowCardMode[y] = 2;
        const lMode = leftCount >= 6 ? smoothedModeInRange(leftHist, 0, 50) : -1;
        const rMode = rightCount >= 6 ? smoothedModeInRange(rightHist, 0, 50) : -1;
        rowLeftMode[y] = lMode;
        rowRightMode[y] = rMode;
        rowBgLuma[y] = lMode >= 0 ? lMode : rMode;
      } else {
        rowBgLuma[y] = 255;
      }
    } else {
      rowBgLuma[y] = 255;
    }
  }

  // Anchor asymmetric rows (e.g. a Canva paint-over box dragged all the way to one card edge)
  // against the nearest symmetric neighboring rows of the same card mode.
  const prevSymY = new Int32Array(height).fill(-1);
  const nextSymY = new Int32Array(height).fill(-1);
  let lastLightSym = -1;
  let lastDarkSym = -1;
  for (let y = 0; y < height; y++) {
    const m = rowCardMode[y];
    if (m === 1) {
      if (rowSymmetric[y]) lastLightSym = y;
      else prevSymY[y] = lastLightSym;
    } else if (m === 2) {
      if (rowSymmetric[y]) lastDarkSym = y;
      else prevSymY[y] = lastDarkSym;
    }
  }
  lastLightSym = -1;
  lastDarkSym = -1;
  for (let y = height - 1; y >= 0; y--) {
    const m = rowCardMode[y];
    if (m === 1) {
      if (rowSymmetric[y]) lastLightSym = y;
      else nextSymY[y] = lastLightSym;
    } else if (m === 2) {
      if (rowSymmetric[y]) lastDarkSym = y;
      else nextSymY[y] = lastDarkSym;
    }
  }

  for (let y = 0; y < height; y++) {
    if (rowCardMode[y] === 0 || rowSymmetric[y] === 1) continue;
    const py = prevSymY[y];
    const ny = nextSymY[y];
    let anchorBg = -1;
    if (py !== -1 && ny !== -1) {
      const pBg = rowBgLuma[py];
      const nBg = rowBgLuma[ny];
      if (Math.abs(pBg - nBg) <= 2.0) {
        anchorBg = (pBg + nBg) * 0.5;
      } else {
        anchorBg = y - py <= ny - y ? pBg : nBg;
      }
    } else if (py !== -1) {
      anchorBg = rowBgLuma[py];
    } else if (ny !== -1) {
      anchorBg = rowBgLuma[ny];
    }

    if (anchorBg >= 0) {
      const lMode = rowLeftMode[y];
      const rMode = rowRightMode[y];
      if (lMode >= 0 && rMode >= 0) {
        rowBgLuma[y] =
          Math.abs(lMode - anchorBg) <= Math.abs(rMode - anchorBg)
            ? lMode
            : rMode;
      } else if (lMode >= 0) {
        rowBgLuma[y] = Math.abs(lMode - anchorBg) <= 1.2 ? lMode : anchorBg;
      } else if (rMode >= 0) {
        rowBgLuma[y] = Math.abs(rMode - anchorBg) <= 1.2 ? rMode : anchorBg;
      } else {
        rowBgLuma[y] = anchorBg;
      }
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
