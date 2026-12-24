import type { HotspotPin } from "./types";

function quantile(sorted: number[], q: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(
    sorted.length - 1,
    Math.max(0, Math.floor(sorted.length * q))
  );
  return sorted[idx];
}

/**
 * Receipt Card Boundary Containment Auditor:
 * Native mobile wallet UIs (iOS UIKit/SwiftUI, Android Jetpack Compose) clip
 * receipt cards strictly inside their vertical side walls `[cardLeft .. cardRight]`.
 *
 * Vector/HTML/SVG AI template generators frequently miscompute sawtooth paths
 * or card widths, causing bright card-white pixels to spill contiguously outward
 * past the established card wall onto the colored outer frame.
 *
 * Strictly requires straight vertical card walls (IQR <= 3px) inset within a
 * non-white outer border (>= 3% width) and horizontally contiguous white spill
 * attached directly to the card edge (immune to AssistiveTouch/status-bar icons).
 */
export function detectCardOverflowHotspots(
  rgba: Uint8ClampedArray,
  width: number,
  height: number
): HotspotPin[] {
  if (width < 260 || height < 320) return [];

  const leftEdges: number[] = [];
  const rightEdges: number[] = [];
  const sampleStep = Math.max(2, Math.floor(height / 140));
  const yBody0 = Math.floor(height * 0.26);
  const yBody1 = Math.floor(height * 0.65);

  for (let y = yBody0; y < yBody1; y += sampleStep) {
    const rowOff = y * width;
    let lx = -1;
    let rx = -1;
    for (let x = 0; x < width; x++) {
      const p = (rowOff + x) * 4;
      const r = rgba[p];
      const g = rgba[p + 1];
      const b = rgba[p + 2];
      if (r >= 228 && g >= 228 && b >= 228 && Math.max(r, g, b) - Math.min(r, g, b) <= 18) {
        if (lx === -1) lx = x;
        rx = x;
      }
    }
    if (lx !== -1 && rx - lx >= width * 0.55) {
      leftEdges.push(lx);
      rightEdges.push(rx);
    }
  }

  if (leftEdges.length < 18) return [];

  leftEdges.sort((a, b) => a - b);
  rightEdges.sort((a, b) => a - b);

  const cardL = quantile(leftEdges, 0.5);
  const cardR = quantile(rightEdges, 0.5);
  const iqrL = quantile(leftEdges, 0.75) - quantile(leftEdges, 0.25);
  const iqrR = quantile(rightEdges, 0.75) - quantile(rightEdges, 0.25);

  // Confirm straight vertical card walls inset inside a colored outer frame
  const minMargin = Math.max(18, Math.floor(width * 0.03));
  if (iqrL > 3 || iqrR > 3) return [];
  if (cardL < minMargin || width - 1 - cardR < minMargin) return [];

  // Scan the card + sawtooth vertical band for contiguous white overflow past cardL or cardR
  const yScan0 = Math.floor(height * 0.24);
  const yScan1 = Math.floor(height * 0.92);
  const minSpillPx = Math.max(16, Math.floor(width * 0.018));

  let rightSpillRows = 0;
  let rightMaxReach = 0;
  let rightMinY = height;
  let rightMaxY = 0;

  let leftSpillRows = 0;
  let leftMaxReach = 0;
  let leftMinY = height;
  let leftMaxY = 0;

  const isBrightCardWhite = (rowOff: number, x: number): boolean => {
    const p = (rowOff + x) * 4;
    const r = rgba[p];
    const g = rgba[p + 1];
    const b = rgba[p + 2];
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    return lum >= 236 && Math.max(r, g, b) - Math.min(r, g, b) <= 14;
  };

  for (let y = yScan0; y < yScan1; y++) {
    const rowOff = y * width;

    // Measure right wall contiguous spill (allowing up to 2px anti-aliased seam right at cardR)
    let rightReach = 0;
    if (
      isBrightCardWhite(rowOff, Math.min(width - 1, cardR)) ||
      isBrightCardWhite(rowOff, Math.min(width - 1, cardR + 1)) ||
      isBrightCardWhite(rowOff, Math.min(width - 1, cardR + 2))
    ) {
      let gaps = 0;
      for (let x = cardR + 1; x < width; x++) {
        if (isBrightCardWhite(rowOff, x)) {
          rightReach = x - cardR;
          gaps = 0;
        } else {
          gaps++;
          if (gaps > 3) break;
        }
      }
    }

    // Measure left wall contiguous spill
    let leftReach = 0;
    if (
      isBrightCardWhite(rowOff, Math.max(0, cardL)) ||
      isBrightCardWhite(rowOff, Math.max(0, cardL - 1)) ||
      isBrightCardWhite(rowOff, Math.max(0, cardL - 2))
    ) {
      let gaps = 0;
      for (let x = cardL - 1; x >= 0; x--) {
        if (isBrightCardWhite(rowOff, x)) {
          leftReach = cardL - x;
          gaps = 0;
        } else {
          gaps++;
          if (gaps > 3) break;
        }
      }
    }

    // Ignore symmetric full-width white sheets (sticky footers, bottom nav bars, modal sheets)
    if (leftReach >= 6 && rightReach >= 6) continue;

    if (rightReach >= minSpillPx && leftReach < 4) {
      rightSpillRows++;
      if (rightReach > rightMaxReach) rightMaxReach = rightReach;
      if (y < rightMinY) rightMinY = y;
      if (y > rightMaxY) rightMaxY = y;
    } else if (leftReach >= minSpillPx && rightReach < 4) {
      leftSpillRows++;
      if (leftReach > leftMaxReach) leftMaxReach = leftReach;
      if (y < leftMinY) leftMinY = y;
      if (y > leftMaxY) leftMaxY = y;
    }
  }

  const maxSpillSpanY = Math.max(40, Math.floor(height * 0.16));
  const pins: HotspotPin[] = [];
  if (rightSpillRows >= 6 && rightMaxY - rightMinY + 1 <= maxSpillSpanY) {
    const x0 = Math.max(0, (cardR - 8) / width);
    const y0 = Math.max(0, (rightMinY - 10) / height);
    const w = Math.min(1 - x0, Math.max(0.06, (rightMaxReach + 16) / width));
    const h = Math.min(1 - y0, Math.max(0.04, (rightMaxY - rightMinY + 20) / height));
    pins.push({
      id: "geom-overflow-r",
      x: x0,
      y: y0,
      w,
      h,
      cx: Math.min(0.95, x0 + w / 2),
      cy: y0 + h / 2,
      zScore: Number(Math.min(9.5, 4.2 + rightMaxReach / 14).toFixed(2)),
      peakEnergy: Math.min(255, rightMaxReach * 4),
      lens: "coverup",
      severity: "high",
      label: "Card edge overflow",
    });
  }

  if (leftSpillRows >= 6 && leftMaxY - leftMinY + 1 <= maxSpillSpanY) {
    const x0 = Math.max(0, (cardL - leftMaxReach - 8) / width);
    const y0 = Math.max(0, (leftMinY - 10) / height);
    const w = Math.min(1 - x0, Math.max(0.06, (leftMaxReach + 16) / width));
    const h = Math.min(1 - y0, Math.max(0.04, (leftMaxY - leftMinY + 20) / height));
    pins.push({
      id: "geom-overflow-l",
      x: x0,
      y: y0,
      w,
      h,
      cx: Math.max(0.05, x0 + w / 2),
      cy: y0 + h / 2,
      zScore: Number(Math.min(9.5, 4.2 + leftMaxReach / 14).toFixed(2)),
      peakEnergy: Math.min(255, leftMaxReach * 4),
      lens: "coverup",
      severity: "high",
      label: "Card edge overflow",
    });
  }

  return pins;
}
