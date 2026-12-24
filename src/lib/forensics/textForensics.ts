import type { HotspotPin } from "./types";

export interface TextForensicsOptions {
  isNonJpeg?: boolean;
}

interface SideMetrics {
  inkR: number;
  inkG: number;
  inkB: number;
  lum: number;
  cR: number;
  cG: number;
  cB: number;
  chPerEdge: number;
  ix0: number;
  ix1: number;
  iy0: number;
  iy1: number;
  hInk: number;
}

/**
 * Same-Row Text Ink Chromaticity & Bidirectional JPEG Halo-Ringing Auditor:
 * Catches `#FFFFFF`-on-`#FFFFFF` copy-paste splices and freshly re-typed amounts
 * where Cover-Up X-Ray sees zero background delta and Receipt Math passes:
 *
 * 1. Bidirectional Perimeter-Normalized Chroma Halo Asymmetry:
 *    - Splicing JPEG digits onto a lossless PNG produces 6x-10x more near-white
 *      Cb/Cr ringing pixels per stroke edge than untouched PNG labels on the same row.
 *    - Typing crisp vector digits onto a JPEG receipt produces the inverse asymmetry
 *      (untouched JPEG labels carry heavy ringing while typed digits have ~0).
 * 2. Same-Row Dark-Ink Chromatic Discrepancy:
 *    - Compares darkest-25% core ink chromaticity `(R-Y, G-Y, B-Y)` when BOTH
 *      label and value use dark primary ink (`lum <= 72`), automatically ignoring
 *      intentional gray-label + black-value UIs (Maya, GoTyme, SeaBank, BPI) while
 *      catching spliced JPEG ink darkening and mismatched editor colors (`#000000`
 *      or wrong navy vs native brand navy) even after Messenger Q79 compression.
 */
export function detectTextSpliceHotspots(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  options: TextForensicsOptions = {}
): HotspotPin[] {
  if (width < 220 || height < 260) return [];
  const isNonJpeg = Boolean(options.isNonJpeg);

  const yStart = Math.floor(height * 0.18);
  const yEnd = Math.floor(height * 0.64);
  const scanH = yEnd - yStart;
  if (scanH < 30) return [];

  const lx0 = Math.floor(width * 0.06);
  const lx1 = Math.floor(width * 0.49);
  const rx0 = Math.floor(width * 0.53);
  const rx1 = Math.floor(width * 0.94);

  const rowLi = new Uint16Array(scanH);
  const rowRi = new Uint16Array(scanH);

  for (let i = 0; i < scanH; i++) {
    const rowOff = (yStart + i) * width;
    let li = 0;
    for (let x = lx0; x < lx1; x++) {
      const p = (rowOff + x) * 4;
      const lum = 0.299 * rgba[p] + 0.587 * rgba[p + 1] + 0.114 * rgba[p + 2];
      if (lum < 145) li++;
    }
    let ri = 0;
    for (let x = rx0; x < rx1; x++) {
      const p = (rowOff + x) * 4;
      const lum = 0.299 * rgba[p] + 0.587 * rgba[p + 1] + 0.114 * rgba[p + 2];
      if (lum < 145) ri++;
    }
    rowLi[i] = li;
    rowRi[i] = ri;
  }

  // Segment horizontal text bands where both left and right columns carry ink
  const bands: [number, number][] = [];
  let inBand = false;
  let b0 = 0;
  for (let i = 0; i <= scanH; i++) {
    const active = i < scanH && (rowLi[i] >= 4 || rowRi[i] >= 4);
    if (active && !inBand) {
      inBand = true;
      b0 = i;
    } else if (!active && inBand) {
      inBand = false;
      if (i - b0 >= 10 && i - b0 <= Math.floor(height * 0.12)) {
        let lTot = 0;
        let rTot = 0;
        for (let k = b0; k < i; k++) {
          lTot += rowLi[k];
          rTot += rowRi[k];
        }
        if (lTot > 30 && rTot > 30) {
          bands.push([yStart + b0, yStart + i]);
        }
      }
    }
  }

  const pins: HotspotPin[] = [];
  const gapX0 = Math.floor(width * 0.44);
  const gapX1 = Math.floor(width * 0.56);

  const measureSide = (
    by0: number,
    by1: number,
    xs0: number,
    xs1: number,
    pad: number
  ): SideMetrics | null => {
    let ix0 = xs1;
    let ix1 = xs0;
    let iy0 = by1;
    let iy1 = by0;
    const darkR: number[] = [];
    const darkG: number[] = [];
    const darkB: number[] = [];
    const darkL: number[] = [];
    let edgeCnt = 0;

    for (let y = by0; y < by1; y++) {
      const rowOff = y * width;
      for (let x = xs0; x < xs1; x++) {
        const p = (rowOff + x) * 4;
        const r = rgba[p];
        const g = rgba[p + 1];
        const b = rgba[p + 2];
        const lum = 0.299 * r + 0.587 * g + 0.114 * b;
        if (lum < 130) {
          if (x < ix0) ix0 = x;
          if (x > ix1) ix1 = x;
          if (y < iy0) iy0 = y;
          if (y > iy1) iy1 = y;
          darkR.push(r);
          darkG.push(g);
          darkB.push(b);
          darkL.push(lum);

          if (x > 0 && x < width - 1 && y > 0 && y < height - 1) {
            const pL = p - 4;
            const pR = p + 4;
            const pU = p - width * 4;
            const pD = p + width * 4;
            if (
              0.299 * rgba[pL] + 0.587 * rgba[pL + 1] + 0.114 * rgba[pL + 2] >= 150 ||
              0.299 * rgba[pR] + 0.587 * rgba[pR + 1] + 0.114 * rgba[pR + 2] >= 150 ||
              0.299 * rgba[pU] + 0.587 * rgba[pU + 1] + 0.114 * rgba[pU + 2] >= 150 ||
              0.299 * rgba[pD] + 0.587 * rgba[pD + 1] + 0.114 * rgba[pD + 2] >= 150
            ) {
              edgeCnt++;
            }
          }
        }
      }
    }

    const nDark = darkL.length;
    if (nDark < 30 || edgeCnt < 20) return null;

    // Select darkest 25% core ink pixels (eliminates anti-aliased edge bleed)
    const indices = Array.from({ length: nDark }, (_, idx) => idx);
    indices.sort((a, b) => darkL[a] - darkL[b]);
    const coreCount = Math.max(8, (nDark / 4) | 0);
    let sR = 0;
    let sG = 0;
    let sB = 0;
    let sL = 0;
    for (let k = 0; k < coreCount; k++) {
      const idx = indices[k];
      sR += darkR[idx];
      sG += darkG[idx];
      sB += darkB[idx];
      sL += darkL[idx];
    }
    const inkR = sR / coreCount;
    const inkG = sG / coreCount;
    const inkB = sB / coreCount;
    const lum = sL / coreCount;

    // Count near-white chroma-tinted ringing halo pixels around the tight text bbox
    const py0 = Math.max(0, by0 - pad);
    const py1 = Math.min(height, by1 + pad);
    const px0 = Math.max(xs0, ix0 - pad);
    const px1 = Math.min(xs1, ix1 + pad);
    let chromaHalo = 0;
    for (let y = py0; y < py1; y++) {
      const rowOff = y * width;
      for (let x = px0; x < px1; x++) {
        const p = (rowOff + x) * 4;
        const r = rgba[p];
        const g = rgba[p + 1];
        const b = rgba[p + 2];
        const lVal = 0.299 * r + 0.587 * g + 0.114 * b;
        if (lVal >= 238) {
          const sp = Math.max(r, g, b) - Math.min(r, g, b);
          if (sp >= 3) chromaHalo++;
        }
      }
    }

    return {
      inkR,
      inkG,
      inkB,
      lum,
      cR: inkR - lum,
      cG: inkG - lum,
      cB: inkB - lum,
      chPerEdge: chromaHalo / edgeCnt,
      ix0,
      ix1,
      iy0,
      iy1,
      hInk: iy1 - iy0 + 1,
    };
  };

  for (const [by0, by1] of bands) {
    // Confirm this band is a genuine two-column key-value row sitting on a bright pure-white card
    // (centered headlines / recipient names have ink inside the center gap -> skipped cleanly)
    let gapTotal = 0;
    let gapWhite = 0;
    let gapDark = 0;
    for (let y = by0; y < by1; y += 2) {
      const rowOff = y * width;
      for (let x = gapX0; x < gapX1; x += 3) {
        const p = (rowOff + x) * 4;
        const r = rgba[p];
        const g = rgba[p + 1];
        const b = rgba[p + 2];
        const lum = 0.299 * r + 0.587 * g + 0.114 * b;
        const sp = Math.max(r, g, b) - Math.min(r, g, b);
        gapTotal++;
        if (lum >= 250 && sp <= 4) gapWhite++;
        if (lum < 170) gapDark++;
      }
    }
    if (gapTotal === 0 || gapWhite / gapTotal < 0.85 || gapDark / gapTotal > 0.04) {
      continue;
    }

    const pad = Math.max(6, Math.round((by1 - by0) * 0.35));
    const L = measureSide(by0, by1, lx0, Math.floor(width * 0.5), pad);
    const R = measureSide(by0, by1, Math.floor(width * 0.52), rx1, pad);
    if (!L || !R) continue;

    // Ensure the two columns are separated cleanly (not one continuous sentence)
    if (R.ix0 - L.ix1 < width * 0.08) continue;

    const maxCh = Math.max(L.chPerEdge, R.chPerEdge);
    const chRatio = Math.max(
      (R.chPerEdge + 0.05) / (L.chPerEdge + 0.05),
      (L.chPerEdge + 0.05) / (R.chPerEdge + 0.05)
    );
    const haloHit = chRatio >= 3.0 && maxCh >= 0.65;

    const bothDark = L.lum <= 72 && R.lum <= 72;
    const rgbDist = Math.hypot(L.inkR - R.inkR, L.inkG - R.inkG, L.inkB - R.inkB);
    const chromaDist = Math.hypot(L.cR - R.cR, L.cG - R.cG, L.cB - R.cB);
    const heightRatio = Math.max(L.hInk, R.hInk) / Math.max(1, Math.min(L.hInk, R.hInk));
    const tightThreshold = isNonJpeg || heightRatio <= 1.25;
    const inkHit =
      bothDark &&
      (tightThreshold
        ? chromaDist >= 9.0 && rgbDist >= 11.0
        : chromaDist >= 13.0 && rgbDist >= 14.5);

    if (!haloHit && !inkHit) continue;

    const x = Math.max(0, (R.ix0 - pad) / width);
    const y = Math.max(0, (R.iy0 - pad) / height);
    const w = Math.min(1 - x, Math.max(0.08, (R.ix1 - R.ix0 + pad * 2) / width));
    const h = Math.min(1 - y, Math.max(0.035, (R.iy1 - R.iy0 + pad * 2) / height));

    const zScore = haloHit
      ? Math.min(9.9, Number((2.2 + chRatio * 0.75).toFixed(2)))
      : Math.min(9.9, Number((2.0 + chromaDist * 0.22).toFixed(2)));

    pins.push({
      id: `text-${pins.length + 1}`,
      x,
      y,
      w,
      h,
      cx: x + w / 2,
      cy: y + h / 2,
      zScore,
      peakEnergy: haloHit ? Math.min(255, Math.round(maxCh * 45)) : Math.min(255, Math.round(rgbDist * 8)),
      lens: "chroma",
      severity: haloHit || chromaDist >= 13 ? "high" : "medium",
      label: haloHit ? "Text halo splice" : "Ink color mismatch",
    });
  }

  pins.sort((a, b) => b.zScore - a.zScore);
  return pins.slice(0, 2);
}
