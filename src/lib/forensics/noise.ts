function axisOsc(c: number, a: number, b: number): number {
  const d1 = c - a;
  const d2 = c - b;
  if (d1 * d2 > 0) {
    const abs1 = d1 < 0 ? -d1 : d1;
    const abs2 = d2 < 0 ? -d2 : d2;
    return abs1 < abs2 ? abs1 : abs2;
  }
  return 0;
}

/**
 * Dual-Scale Noise Floor & Neural VAE Mottling Lens:
 * 1. Classic 3x3 high-pass Laplacian residual isolating fine pixel grain and
 *    spliced-region noise differences.
 * 2. 8x8 flat-block 2D non-monotonic DC mottling residual exposing low-amplitude
 *    neural VAE clouding across flat card/brand surfaces — even after Messenger
 *    or WhatsApp JPEG compression smooths away 1px grain (stays 0 on flat native
 *    OS screenshots and monotonic CSS gradients).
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

  // Pass 1: 3x3 high-pass Laplacian pixel residual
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

      const mag = Math.abs(lap) / 4;
      out[row + x] = Math.min(255, mag * 9.5);
    }
  }

  // Pass 2: 8x8 flat-block 2D non-monotonic VAE DC mottling visual overlay
  const bxCols = (width / 8) | 0;
  const byRows = (height / 8) | 0;
  if (bxCols >= 6 && byRows >= 6) {
    const nBlk = bxCols * byRows;
    const isFlat = new Uint8Array(nBlk);
    const meanR = new Float32Array(nBlk);
    const meanG = new Float32Array(nBlk);
    const meanB = new Float32Array(nBlk);

    for (let by = 1; by < byRows - 1; by++) {
      const py0 = by * 8;
      for (let bx = 1; bx < bxCols - 1; bx++) {
        const px0 = bx * 8;
        let sr = 0;
        let sg = 0;
        let sb = 0;
        let minR = 255;
        let maxR = 0;
        let minG = 255;
        let maxG = 0;
        let minB = 255;
        let maxB = 0;

        for (let dy = 0; dy < 8; dy++) {
          const row = (py0 + dy) * width + px0;
          for (let dx = 0; dx < 8; dx++) {
            const p = (row + dx) * 4;
            const r = rgba[p];
            const g = rgba[p + 1];
            const b = rgba[p + 2];
            sr += r;
            sg += g;
            sb += b;
            if (r < minR) minR = r;
            if (r > maxR) maxR = r;
            if (g < minG) minG = g;
            if (g > maxG) maxG = g;
            if (b < minB) minB = b;
            if (b > maxB) maxB = b;
          }
        }

        if (maxR - minR <= 14 && maxG - minG <= 14 && maxB - minB <= 14) {
          const idx = by * bxCols + bx;
          isFlat[idx] = 1;
          meanR[idx] = sr / 64;
          meanG[idx] = sg / 64;
          meanB[idx] = sb / 64;
        }
      }
    }

    for (let by = 2; by < byRows - 2; by++) {
      for (let bx = 2; bx < bxCols - 2; bx++) {
        const idx = by * bxCols + bx;
        if (!isFlat[idx]) continue;

        const cR = meanR[idx];
        const cG = meanG[idx];
        const cB = meanB[idx];

        let haloOk = true;
        for (let dby = -1; dby <= 1 && haloOk; dby++) {
          const nbRow = (by + dby) * bxCols;
          for (let dbx = -1; dbx <= 1; dbx++) {
            if (dby === 0 && dbx === 0) continue;
            const nb = nbRow + (bx + dbx);
            if (
              !isFlat[nb] ||
              Math.abs(cR - meanR[nb]) > 5 ||
              Math.abs(cG - meanG[nb]) > 5 ||
              Math.abs(cB - meanB[nb]) > 5
            ) {
              haloOk = false;
              break;
            }
          }
        }
        if (!haloOk) continue;

        const idxL = idx - 1;
        const idxR = idx + 1;
        const idxU = idx - bxCols;
        const idxD = idx + bxCols;
        const ox = Math.max(
          axisOsc(cR, meanR[idxL], meanR[idxR]),
          axisOsc(cG, meanG[idxL], meanG[idxR]),
          axisOsc(cB, meanB[idxL], meanB[idxR])
        );
        const oy = Math.max(
          axisOsc(cR, meanR[idxU], meanR[idxD]),
          axisOsc(cG, meanG[idxU], meanG[idxD]),
          axisOsc(cB, meanB[idxU], meanB[idxD])
        );

        // Reveal genuine 2D non-monotonic VAE block-DC clouds inside the Noise loupe
        if (ox >= 0.04 && oy >= 0.04) {
          const minOsc = ox < oy ? ox : oy;
          const maxOsc = ox > oy ? ox : oy;
          const mottleEnergy = Math.min(185, minOsc * 300 + maxOsc * 95);
          const py0 = by * 8;
          const px0 = bx * 8;
          for (let dy = 0; dy < 8; dy++) {
            const row = (py0 + dy) * width + px0;
            for (let dx = 0; dx < 8; dx++) {
              if (mottleEnergy > out[row + dx]) {
                out[row + dx] = mottleEnergy;
              }
            }
          }
        }
      }
    }
  }

  return out;
}
