/**
 * Error Level Analysis (ELA) — Luminance-Dominant & Chroma-Subsampling Aware:
 * Measures per-pixel divergence between the original image and a fixed-quality
 * JPEG re-encoding (Q=90). Because JPEG 4:2:0 chroma subsampling naturally
 * creates large R/B deltas on saturated single-pass brand logos (e.g. blue
 * e-wallet headers), weighting luminance (ΔY) heavily and dampening chroma
 * error on high-saturation pixels prevents false alarms while keeping genuine
 * multi-generation spliced regions burning hot crimson.
 */
export function computeElaScalar(
  origRgba: Uint8ClampedArray,
  recompRgba: Uint8ClampedArray,
  width: number,
  height: number
): Float32Array {
  const total = width * height;
  const out = new Float32Array(total);
  const len = Math.min(origRgba.length, recompRgba.length);
  const origY = new Float32Array(total);

  for (let i = 0; i < total; i++) {
    const p = i * 4;
    if (p + 2 >= len) break;
    origY[i] = 0.299 * origRgba[p] + 0.587 * origRgba[p + 1] + 0.114 * origRgba[p + 2];
  }

  const baseAmplify = 21;

  for (let y = 0; y < height; y++) {
    const rowOff = y * width;
    const yUp = y > 0 ? y - 1 : 0;
    const yDown = y < height - 1 ? y + 1 : height - 1;

    for (let x = 0; x < width; x++) {
      const i = rowOff + x;
      const p = i * 4;
      if (p + 2 >= len) break;

      const r1 = origRgba[p];
      const g1 = origRgba[p + 1];
      const b1 = origRgba[p + 2];
      const r2 = recompRgba[p];
      const g2 = recompRgba[p + 1];
      const b2 = recompRgba[p + 2];

      const y1 = origY[i];
      const y2 = 0.299 * r2 + 0.587 * g2 + 0.114 * b2;
      const dy = Math.abs(y1 - y2);

      const dr = Math.abs(r1 - r2);
      const dg = Math.abs(g1 - g2);
      const db = Math.abs(b1 - b2);
      const rgbAvg = (dr + dg + db) / 3;

      // Dampen chroma-induced RGB error on highly saturated areas (4:2:0 artifact)
      const maxC = r1 > g1 ? (r1 > b1 ? r1 : b1) : g1 > b1 ? g1 : b1;
      const minC = r1 < g1 ? (r1 < b1 ? r1 : b1) : g1 < b1 ? g1 : b1;
      const sat = maxC - minC;
      const satDampen = sat > 90 ? 0.28 : 1.0;

      // Dampen natural JPEG DCT ringing on extreme 1px binary edges (QR codes, sharp icons)
      const xLeft = x > 0 ? x - 1 : 0;
      const xRight = x < width - 1 ? x + 1 : width - 1;
      const edgeGrad =
        Math.abs(origY[rowOff + xRight] - origY[rowOff + xLeft]) +
        Math.abs(origY[yDown * width + x] - origY[yUp * width + x]);
      const edgeDampen = edgeGrad > 200 ? 0.45 : 1.0;

      // Suppress tiny single-pass rounding floor (<= 1.1 luminance level)
      const blended = (dy * 0.78 + rgbAvg * 0.22 * satDampen) * edgeDampen;
      const cleaned = blended > 1.1 ? blended - 0.8 : 0;

      out[i] = cleaned * baseAmplify;
    }
  }

  return out;
}
