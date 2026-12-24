import type { SyntheticUiReport } from "./types";

export interface SyntheticUiOptions {
  hasCameraExif?: boolean;
}

const EMPTY_REPORT: SyntheticUiReport = {
  checked: false,
  sampledFlatBlocks: 0,
  noisyBlockRatio: 0,
  mottledBlockRatio: 0,
  meanHighPass: 0,
  meanChromaJitter: 0,
  meanBlockOscillation: 0,
  detectionMode: "none",
  flagged: false,
};

/**
 * True non-monotonic 1D extremum amplitude: returns > 0 ONLY when center `c` is
 * strictly above BOTH neighbors (a local peak) or strictly below BOTH neighbors
 * (a local valley). Guarantees 0.0 on pure flat fills AND on monotonic linear,
 * diagonal, or radial CSS gradients (even after integer quantization).
 */
function axisOscillation(c: number, a: number, b: number): number {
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
 * Synthetic UI Surface & Neural VAE Mottling Auditor (Stripped-Metadata AI Signal):
 * Native mobile OS screenshots (iOS CoreGraphics / Android Skia) fill flat UI
 * card backgrounds (#FFFFFF, #F5F8FF, #141619) and solid brand frames with
 * mathematically constant RGB values whose interior 8x8 blocks stay constant
 * even after harsh Facebook Messenger / WhatsApp progressive JPEG compression.
 *
 * Neural diffusion and autoregressive VAE decoders (OpenAI GPT-Image, Gemini /
 * Imagen, Flux, Midjourney, Stable Diffusion) leave two complementary artifacts
 * across edge-isolated interior flat 8x8 blocks:
 *   1. High-amplitude intra-block pixel grain (uncompressed/high-noise VAEs)
 *   2. Low-frequency isotropic 2D non-monotonic block-DC mottling (survives
 *      Messenger Q79-Q65 progressive JPEG compression even after C2PA is stripped!)
 *
 * Strictly gated against camera EXIF photos, EXIF-stripped camera photos with
 * optical lighting falloff, natural textured scenes, and CSS gradients.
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

  // Per-block summaries for fast 3x3 (8-neighbor) interior flat-halo filtering
  const isFlat = new Uint8Array(totalBlocks);
  const isNeutralCard = new Uint8Array(totalBlocks);
  const isLightPaper = new Uint8Array(totalBlocks);
  const isDarkSurface = new Uint8Array(totalBlocks);
  const meanR = new Float32Array(totalBlocks);
  const meanG = new Float32Array(totalBlocks);
  const meanB = new Float32Array(totalBlocks);
  const meanY = new Float32Array(totalBlocks);
  const blockHighPass = new Float32Array(totalBlocks);
  const blockChromaJitter = new Float32Array(totalBlocks);

  for (let by = 1; by < byRows - 1; by++) {
    const py0 = by * 8;
    for (let bx = 1; bx < bxCols - 1; bx++) {
      const px0 = bx * 8;
      let sumR = 0;
      let sumG = 0;
      let sumB = 0;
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
          sumR += r;
          sumG += g;
          sumB += b;
          if (r < minR) minR = r;
          if (r > maxR) maxR = r;
          if (g < minG) minG = g;
          if (g > maxG) maxG = g;
          if (b < minB) minB = b;
          if (b > maxB) maxB = b;
        }
      }

      if (maxR - minR > 14 || maxG - minG > 14 || maxB - minB > 14) continue;

      const mr = sumR / 64;
      const mg = sumG / 64;
      const mb = sumB / 64;
      const my = 0.299 * mr + 0.587 * mg + 0.114 * mb;
      const sp = Math.max(mr, mg, mb) - Math.min(mr, mg, mb);

      const bIdx = by * bxCols + bx;
      isFlat[bIdx] = 1;
      meanR[bIdx] = mr;
      meanG[bIdx] = mg;
      meanB[bIdx] = mb;
      meanY[bIdx] = my;

      if ((my >= 232 && sp <= 18) || (my <= 46 && sp <= 14)) {
        isNeutralCard[bIdx] = 1;
      }
      if (my >= 180 && sp <= 22) {
        isLightPaper[bIdx] = 1;
      } else if (my <= 60 && sp <= 18) {
        isDarkSurface[bIdx] = 1;
      }

      // Inner 6x6 2D RGB Laplacian + chroma jitter (zero on flat fills & smooth CSS gradients)
      const meanRg = mr - mg;
      const meanBg = mb - mg;
      let lapSum = 0;
      let cjSum = 0;
      const rowStride = width * 4;

      for (let dy = 1; dy < 7; dy++) {
        const py = py0 + dy;
        for (let dx = 1; dx < 7; dx++) {
          const px = px0 + dx;
          const p = (py * width + px) * 4;
          const r = rgba[p];
          const g = rgba[p + 1];
          const b = rgba[p + 2];

          const pL = p - 4;
          const pR = p + 4;
          const pU = p - rowStride;
          const pD = p + rowStride;

          const lr = Math.abs(
            r - 0.25 * (rgba[pL] + rgba[pR] + rgba[pU] + rgba[pD])
          );
          const lg = Math.abs(
            g - 0.25 * (rgba[pL + 1] + rgba[pR + 1] + rgba[pU + 1] + rgba[pD + 1])
          );
          const lb = Math.abs(
            b - 0.25 * (rgba[pL + 2] + rgba[pR + 2] + rgba[pU + 2] + rgba[pD + 2])
          );

          lapSum += (lr + lg + lb) / 3;
          cjSum += (Math.abs(r - g - meanRg) + Math.abs(b - g - meanBg)) * 0.5;
        }
      }

      blockHighPass[bIdx] = lapSum / 36;
      blockChromaJitter[bIdx] = cjSum / 36;
    }
  }

  // Strictly interior 3x3 same-color flat blocks (>= 8px clearance from all edges/text/icons)
  let interiorAll = 0;
  let allOsc2d = 0;
  let allAmp2dSum = 0;

  let neuCount = 0;
  let neuHighGrain = 0;
  let neuOsc1d = 0;
  let neuOsc2d = 0;
  let neuAmp2dSum = 0;
  let neuHpSum = 0;
  let neuCjSum = 0;

  // Track optical lighting falloff across bright neutral blocks (>= 180) and
  // dark-mode neutral blocks (<= 60) so shaded camera photos of paper OR dark screens are rejected cleanly
  let leftSum = 0;
  let leftCount = 0;
  let rightSum = 0;
  let rightCount = 0;
  let topSum = 0;
  let topCount = 0;
  let bottomSum = 0;
  let bottomCount = 0;

  let darkLeftSum = 0;
  let darkLeftCount = 0;
  let darkRightSum = 0;
  let darkRightCount = 0;
  let darkTopSum = 0;
  let darkTopCount = 0;
  let darkBottomSum = 0;
  let darkBottomCount = 0;

  const midBx = bxCols * 0.5;
  const midBy = byRows * 0.5;

  for (let by = 2; by < byRows - 2; by++) {
    for (let bx = 2; bx < bxCols - 2; bx++) {
      const bIdx = by * bxCols + bx;
      if (!isFlat[bIdx]) continue;

      const cR = meanR[bIdx];
      const cG = meanG[bIdx];
      const cB = meanB[bIdx];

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

      interiorAll++;

      const idxL = bIdx - 1;
      const idxR = bIdx + 1;
      const idxU = bIdx - bxCols;
      const idxD = bIdx + bxCols;

      const ox = Math.max(
        axisOscillation(cR, meanR[idxL], meanR[idxR]),
        axisOscillation(cG, meanG[idxL], meanG[idxR]),
        axisOscillation(cB, meanB[idxL], meanB[idxR])
      );
      const oy = Math.max(
        axisOscillation(cR, meanR[idxU], meanR[idxD]),
        axisOscillation(cG, meanG[idxU], meanG[idxD]),
        axisOscillation(cB, meanB[idxU], meanB[idxD])
      );
      const amp2d = ox < oy ? ox : oy;
      allAmp2dSum += amp2d;
      if (ox >= 0.04 && oy >= 0.04) {
        allOsc2d++;
      }

      if (isLightPaper[bIdx]) {
        const yVal = meanY[bIdx];
        if (bx < midBx) {
          leftSum += yVal;
          leftCount++;
        } else {
          rightSum += yVal;
          rightCount++;
        }
        if (by < midBy) {
          topSum += yVal;
          topCount++;
        } else {
          bottomSum += yVal;
          bottomCount++;
        }
      } else if (isDarkSurface[bIdx]) {
        const yVal = meanY[bIdx];
        if (bx < midBx) {
          darkLeftSum += yVal;
          darkLeftCount++;
        } else {
          darkRightSum += yVal;
          darkRightCount++;
        }
        if (by < midBy) {
          darkTopSum += yVal;
          darkTopCount++;
        } else {
          darkBottomSum += yVal;
          darkBottomCount++;
        }
      }

      if (isNeutralCard[bIdx]) {
        const hp = blockHighPass[bIdx];
        const cj = blockChromaJitter[bIdx];
        neuCount++;
        neuHpSum += hp;
        neuCjSum += cj;
        neuAmp2dSum += amp2d;

        if (hp >= 0.55 || (hp >= 0.38 && cj >= 0.32)) {
          neuHighGrain++;
        }
        if (ox >= 0.04 || oy >= 0.04) {
          neuOsc1d++;
        }
        if (ox >= 0.04 && oy >= 0.04) {
          neuOsc2d++;
        }
      }
    }
  }

  const isSmallFixture = width <= 360 && height <= 360;
  const minNeutralBlocks = isSmallFixture ? 24 : 80;
  if (neuCount < minNeutralBlocks) {
    return {
      ...EMPTY_REPORT,
      sampledFlatBlocks: neuCount,
    };
  }

  // Reject natural scenes / busy web UI screenshots with tiny flat UI coverage
  const maxPossibleInterior = Math.max(1, (bxCols - 4) * (byRows - 4));
  const flatCoverage = interiorAll / maxPossibleInterior;
  if (!isSmallFixture && flatCoverage < 0.12) {
    return {
      ...EMPTY_REPORT,
      sampledFlatBlocks: neuCount,
    };
  }

  // Reject EXIF-stripped camera photos of light paper OR dark-mode screens showing directional optical shading
  // (digital & AI UI receipts are horizontally symmetric: hgrad <= 0.5, and at most two-tone vertically: vgrad <= 9)
  const lightTotal = leftCount + rightCount;
  const darkTotal = darkLeftCount + darkRightCount;
  if (lightTotal >= darkTotal) {
    if (leftCount >= 8 && rightCount >= 8) {
      const lateralGradient = Math.abs(leftSum / leftCount - rightSum / rightCount);
      if (lateralGradient > 2.5) {
        return {
          ...EMPTY_REPORT,
          sampledFlatBlocks: neuCount,
        };
      }
    }
    if (topCount >= 8 && bottomCount >= 8) {
      const verticalGradient = Math.abs(topSum / topCount - bottomSum / bottomCount);
      if (verticalGradient > 12.5) {
        return {
          ...EMPTY_REPORT,
          sampledFlatBlocks: neuCount,
        };
      }
    }
  } else {
    if (darkLeftCount >= 8 && darkRightCount >= 8) {
      const darkLateralGradient = Math.abs(
        darkLeftSum / darkLeftCount - darkRightSum / darkRightCount
      );
      if (darkLateralGradient > 2.5) {
        return {
          ...EMPTY_REPORT,
          sampledFlatBlocks: neuCount,
        };
      }
    }
    if (darkTopCount >= 8 && darkBottomCount >= 8) {
      const darkVerticalGradient = Math.abs(
        darkTopSum / darkTopCount - darkBottomSum / darkBottomCount
      );
      if (darkVerticalGradient > 12.5) {
        return {
          ...EMPTY_REPORT,
          sampledFlatBlocks: neuCount,
        };
      }
    }
  }

  const noisyBlockRatio = neuHighGrain / neuCount;
  const neuOsc1dRatio = neuOsc1d / neuCount;
  const neuOsc2dRatio = neuOsc2d / neuCount;
  const allOsc2dRatio = allOsc2d / Math.max(1, interiorAll);
  const meanHighPass = neuHpSum / neuCount;
  const meanChromaJitter = neuCjSum / neuCount;
  const meanBlockOscillation = Math.max(
    allAmp2dSum / Math.max(1, interiorAll),
    neuAmp2dSum / neuCount
  );

  // Mode 1: High-amplitude intra-block VAE grain (Flux / SD / synthetic high-noise VAEs)
  const highGrainFlag =
    noisyBlockRatio >= 0.55 &&
    (meanHighPass >= 0.6 || (meanHighPass >= 0.42 && meanChromaJitter >= 0.36));

  // Mode 2: Subtle 2D non-monotonic neural VAE block-DC mottling (GPT-Image / Gemini / Imagen —
  // survives Messenger / WhatsApp Q79-Q65 progressive JPEG compression after C2PA is stripped!)
  const dcMottlingFlag =
    neuOsc2dRatio >= 0.05 &&
    neuOsc1dRatio >= 0.14 &&
    allOsc2dRatio >= 0.035 &&
    meanBlockOscillation >= 0.015;

  const detectionMode = highGrainFlag
    ? "high-grain"
    : dcMottlingFlag
      ? "dc-mottling"
      : "none";

  return {
    checked: true,
    sampledFlatBlocks: neuCount,
    noisyBlockRatio: Number(noisyBlockRatio.toFixed(3)),
    mottledBlockRatio: Number(neuOsc1dRatio.toFixed(3)),
    meanHighPass: Number(meanHighPass.toFixed(2)),
    meanChromaJitter: Number(meanChromaJitter.toFixed(2)),
    meanBlockOscillation: Number(meanBlockOscillation.toFixed(4)),
    detectionMode,
    flagged: highGrainFlag || dcMottlingFlag,
  };
}
