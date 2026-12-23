import type { SyntheticUiReport } from "./types";

export interface SyntheticUiOptions {
  hasCameraExif?: boolean;
}

const EMPTY_REPORT: SyntheticUiReport = {
  checked: false,
  sampledFlatBlocks: 0,
  noisyBlockRatio: 0,
  meanHighPass: 0,
  meanChromaJitter: 0,
  flagged: false,
};

/**
 * Synthetic UI Surface Auditor (Stripped-Metadata AI Receipt Signal):
 * Native mobile OS screenshots (iOS CoreGraphics / Android Skia) fill flat
 * receipt card backgrounds (#FFFFFF, #F8FAFC, or dark-mode #141619) with
 * mathematically constant RGB values whose 8x8 JPEG blocks decode with near-zero
 * AC variance away from text edges.
 *
 * Neural diffusion / autoregressive VAE decoders (GPT Image, Gemini/Imagen, Flux)
 * leave pervasive low-amplitude luminance micro-grain AND subtle RGB chroma
 * speckle across interior flat card regions even after C2PA/EXIF is stripped.
 *
 * Strictly gated against camera photographs (EXIF Make/Model or lighting gradient)
 * and localized text/JPEG ringing (only edge-isolated flat interior 8x8 blocks).
 */
export function analyzeSyntheticUiSurface(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  options: SyntheticUiOptions = {}
): SyntheticUiReport {
  if (options.hasCameraExif) return EMPTY_REPORT;
  if (width < 128 || height < 128) return EMPTY_REPORT;

  const bxCols = (width / 8) | 0;
  const byRows = (height / 8) | 0;
  const totalBlocks = bxCols * byRows;

  // Per-block summary for fast 4-neighbor flat-halo filtering
  // mode: 0 = not flat UI card, 1 = flat light card, 2 = flat neutral dark card
  const blockMode = new Uint8Array(totalBlocks);
  const blockMeanY = new Float32Array(totalBlocks);
  const blockHighPass = new Float32Array(totalBlocks);
  const blockChromaJitter = new Float32Array(totalBlocks);

  const startBx = Math.max(1, Math.floor(bxCols * 0.1));
  const endBx = Math.min(bxCols - 1, Math.ceil(bxCols * 0.9));
  const startBy = Math.max(1, Math.floor(byRows * 0.1));
  const endBy = Math.min(byRows - 1, Math.ceil(byRows * 0.9));

  for (let by = startBy; by < endBy; by++) {
    const py0 = by * 8;
    for (let bx = startBx; bx < endBx; bx++) {
      const px0 = bx * 8;
      let sumY = 0;
      let sumRg = 0;
      let sumBg = 0;
      let minY = 255;
      let maxY = 0;
      let maxSpread = 0;

      for (let dy = 0; dy < 8; dy++) {
        const row = (py0 + dy) * width + px0;
        for (let dx = 0; dx < 8; dx++) {
          const p = (row + dx) * 4;
          const r = rgba[p];
          const g = rgba[p + 1];
          const b = rgba[p + 2];
          const y = 0.299 * r + 0.587 * g + 0.114 * b;
          sumY += y;
          sumRg += r - g;
          sumBg += b - g;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
          const sp = Math.max(r, g, b) - Math.min(r, g, b);
          if (sp > maxSpread) maxSpread = sp;
        }
      }

      const rangeY = maxY - minY;
      if (rangeY > 16) continue;

      const meanY = sumY / 64;
      const isLightFlat = meanY >= 234 && maxSpread <= 18;
      const isDarkFlat = meanY <= 44 && maxSpread <= 14;
      if (!isLightFlat && !isDarkFlat) continue;

      const meanRg = sumRg / 64;
      const meanBg = sumBg / 64;
      let lapSum = 0;
      let cjSum = 0;

      // 2D Laplacian over inner 6x6 pixels (zero on flat fills AND smooth CSS gradients,
      // spikes on pervasive 1x1 / 2x2 neural VAE micro-grain)
      for (let dy = 1; dy < 7; dy++) {
        const py = py0 + dy;
        for (let dx = 1; dx < 7; dx++) {
          const px = px0 + dx;
          const p = (py * width + px) * 4;
          const r = rgba[p];
          const g = rgba[p + 1];
          const b = rgba[p + 2];
          const yC = 0.299 * r + 0.587 * g + 0.114 * b;

          const pL = p - 4;
          const pR = p + 4;
          const pU = p - width * 4;
          const pD = p + width * 4;
          const yL = 0.299 * rgba[pL] + 0.587 * rgba[pL + 1] + 0.114 * rgba[pL + 2];
          const yR = 0.299 * rgba[pR] + 0.587 * rgba[pR + 1] + 0.114 * rgba[pR + 2];
          const yU = 0.299 * rgba[pU] + 0.587 * rgba[pU + 1] + 0.114 * rgba[pU + 2];
          const yD = 0.299 * rgba[pD] + 0.587 * rgba[pD + 1] + 0.114 * rgba[pD + 2];

          lapSum += Math.abs(yC - 0.25 * (yL + yR + yU + yD));
          cjSum +=
            (Math.abs(r - g - meanRg) + Math.abs(b - g - meanBg)) * 0.5;
        }
      }

      const bIdx = by * bxCols + bx;
      blockMode[bIdx] = isLightFlat ? 1 : 2;
      blockMeanY[bIdx] = meanY;
      blockHighPass[bIdx] = lapSum / 36;
      blockChromaJitter[bIdx] = cjSum / 36;
    }
  }

  // Filter to strictly interior flat blocks whose 4 cardinal neighbors share the same flat mode
  // (guarantees >= 8px clearance from text strokes, dividers, icons, and JPEG edge ringing)
  let sampledFlatBlocks = 0;
  let noisyBlocks = 0;
  let totalHp = 0;
  let totalCj = 0;

  let leftSum = 0;
  let leftCount = 0;
  let rightSum = 0;
  let rightCount = 0;
  let topSum = 0;
  let topCount = 0;
  let bottomSum = 0;
  let bottomCount = 0;
  const midBx = bxCols * 0.5;
  const midBy = byRows * 0.5;

  for (let by = startBy + 1; by < endBy - 1; by++) {
    for (let bx = startBx + 1; bx < endBx - 1; bx++) {
      const bIdx = by * bxCols + bx;
      const mode = blockMode[bIdx];
      if (mode === 0) continue;

      if (
        blockMode[bIdx - 1] !== mode ||
        blockMode[bIdx + 1] !== mode ||
        blockMode[bIdx - bxCols] !== mode ||
        blockMode[bIdx + bxCols] !== mode
      ) {
        continue;
      }

      const hp = blockHighPass[bIdx];
      const cj = blockChromaJitter[bIdx];
      sampledFlatBlocks++;
      totalHp += hp;
      totalCj += cj;

      // Survives both JPEG 4:2:0 chroma subsampling (pervasive interior Laplacian grain)
      // and lossless PNG RGB speckle (coupled luminance + chroma micro-jitter)
      if (hp >= 0.6 || (hp >= 0.42 && cj >= 0.35)) {
        noisyBlocks++;
      }

      const meanY = blockMeanY[bIdx];
      if (bx < midBx) {
        leftSum += meanY;
        leftCount++;
      } else {
        rightSum += meanY;
        rightCount++;
      }
      if (by < midBy) {
        topSum += meanY;
        topCount++;
      } else {
        bottomSum += meanY;
        bottomCount++;
      }
    }
  }

  // Require enough clean flat UI area (excludes photos and busy collages)
  if (sampledFlatBlocks < 24) {
    return {
      ...EMPTY_REPORT,
      sampledFlatBlocks,
    };
  }

  // Reject real camera photos of screens/paper (even with EXIF stripped) that show optical lighting falloff
  if (leftCount >= 8 && rightCount >= 8) {
    const lateralGradient = Math.abs(leftSum / leftCount - rightSum / rightCount);
    if (lateralGradient > 6.5) {
      return {
        ...EMPTY_REPORT,
        sampledFlatBlocks,
      };
    }
  }
  if (topCount >= 8 && bottomCount >= 8) {
    const verticalGradient = Math.abs(topSum / topCount - bottomSum / bottomCount);
    if (verticalGradient > 6.5) {
      return {
        ...EMPTY_REPORT,
        sampledFlatBlocks,
      };
    }
  }

  const noisyBlockRatio = noisyBlocks / sampledFlatBlocks;
  const meanHighPass = totalHp / sampledFlatBlocks;
  const meanChromaJitter = totalCj / sampledFlatBlocks;

  const flagged =
    noisyBlockRatio >= 0.55 &&
    (meanHighPass >= 0.65 || (meanHighPass >= 0.48 && meanChromaJitter >= 0.42));

  return {
    checked: true,
    sampledFlatBlocks,
    noisyBlockRatio: Number(noisyBlockRatio.toFixed(3)),
    meanHighPass: Number(meanHighPass.toFixed(2)),
    meanChromaJitter: Number(meanChromaJitter.toFixed(2)),
    flagged,
  };
}
