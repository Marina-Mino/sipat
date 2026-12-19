import type {
  BaselineAnomaly,
  BaselineAuditResult,
  OcrBbox,
  OcrLine,
} from "./types";

interface GlyphColumn {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
  height: number;
}

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = (sorted.length / 2) | 0;
  return sorted.length % 2 === 0
    ? (sorted[mid - 1] + sorted[mid]) / 2
    : sorted[mid];
}

/**
 * Pixel-level connected-column ink projection inside an OCR bounding box.
 * Even when Tesseract merges "15,000.00" into one word token, scanning column
 * ink extents extracts each individual digit's exact pixel floor (y1) and
 * catches spliced-digit vertical shifts (>= 2.2px) with mathematical precision.
 */
export function measureInkGlyphDrift(
  rgba: Uint8ClampedArray,
  imageWidth: number,
  imageHeight: number,
  bbox: OcrBbox,
  tokenText: string
): BaselineAnomaly | null {
  const padX = 4;
  const padY = 8;
  const rx0 = Math.max(0, Math.floor(bbox.x0) - padX);
  const ry0 = Math.max(0, Math.floor(bbox.y0) - padY);
  const rx1 = Math.min(imageWidth - 1, Math.ceil(bbox.x1) + padX);
  const ry1 = Math.min(imageHeight - 1, Math.ceil(bbox.y1) + padY);
  const rw = rx1 - rx0 + 1;
  const rh = ry1 - ry0 + 1;

  if (rw < 12 || rh < 8) return null;

  // Estimate background luminance from the top and bottom border rows of the crop
  let bgSum = 0;
  let bgCount = 0;
  for (let x = rx0; x <= rx1; x++) {
    for (const y of [ry0, ry1]) {
      const p = (y * imageWidth + x) * 4;
      bgSum += 0.299 * rgba[p] + 0.587 * rgba[p + 1] + 0.114 * rgba[p + 2];
      bgCount++;
    }
  }
  const bgLuma = bgCount > 0 ? bgSum / bgCount : 255;
  const darkOnLight = bgLuma >= 128;

  // Compute per-column ink top (colMinY) and bottom (colMaxY)
  const colMinY = new Int32Array(rw).fill(-1);
  const colMaxY = new Int32Array(rw).fill(-1);

  for (let dx = 0; dx < rw; dx++) {
    const x = rx0 + dx;
    for (let dy = 0; dy < rh; dy++) {
      const y = ry0 + dy;
      const p = (y * imageWidth + x) * 4;
      const luma = 0.299 * rgba[p] + 0.587 * rgba[p + 1] + 0.114 * rgba[p + 2];
      const contrast = darkOnLight ? bgLuma - luma : luma - bgLuma;
      if (contrast > 52) {
        if (colMinY[dx] === -1) colMinY[dx] = y;
        colMaxY[dx] = y;
      }
    }
  }

  // Group contiguous inked columns into individual glyphs
  const rawGlyphs: GlyphColumn[] = [];
  let inGlyph = false;
  let gx0 = 0;
  let gy0 = Number.POSITIVE_INFINITY;
  let gy1 = -1;

  for (let dx = 0; dx <= rw; dx++) {
    const hasInk = dx < rw && colMinY[dx] !== -1;
    if (hasInk) {
      if (!inGlyph) {
        inGlyph = true;
        gx0 = rx0 + dx;
        gy0 = colMinY[dx];
        gy1 = colMaxY[dx];
      } else {
        if (colMinY[dx] < gy0) gy0 = colMinY[dx];
        if (colMaxY[dx] > gy1) gy1 = colMaxY[dx];
      }
    } else if (inGlyph) {
      const gx1 = rx0 + dx - 1;
      const gw = gx1 - gx0 + 1;
      const gh = gy1 - gy0 + 1;
      if (gw >= 2 && gh >= 6) {
        rawGlyphs.push({ x0: gx0, x1: gx1, y0: gy0, y1: gy1, height: gh });
      }
      inGlyph = false;
    }
  }

  if (rawGlyphs.length < 3) return null;

  // Exclude short punctuation marks (commas, periods, hyphens) so only full-height
  // digits/letters are compared against the shared row baseline
  const maxHeight = Math.max(...rawGlyphs.map((g) => g.height));
  const fullGlyphs = rawGlyphs.filter((g) => g.height >= maxHeight * 0.62);
  if (fullGlyphs.length < 3) return null;

  const medBottom = median(fullGlyphs.map((g) => g.y1));
  const medHeight = median(fullGlyphs.map((g) => g.height));

  // Find the most vertically displaced glyph (or contiguous displaced prefix like "15")
  const shifted = fullGlyphs.filter((g) => Math.abs(g.y1 - medBottom) >= 2.0);
  if (shifted.length === 0) return null;

  let worst = shifted[0];
  let worstAbs = Math.abs(worst.y1 - medBottom);
  for (const g of shifted) {
    const abs = Math.abs(g.y1 - medBottom);
    if (abs > worstAbs) {
      worstAbs = abs;
      worst = g;
    }
  }

  // Require at least 2.2px absolute shift AND >= 7% of glyph cap height (prevents anti-aliasing noise)
  if (worstAbs < 2.2 || worstAbs / Math.max(1, medHeight) < 0.07) {
    return null;
  }

  // Group all glyphs displaced in the same direction for a tight highlight box
  const signedDrift = worst.y1 - medBottom;
  const sameDir = shifted.filter(
    (g) =>
      Math.sign(g.y1 - medBottom) === Math.sign(signedDrift) &&
      Math.abs(g.y1 - medBottom) >= worstAbs * 0.65
  );
  const bx0 = Math.min(...sameDir.map((g) => g.x0));
  const by0 = Math.min(...sameDir.map((g) => g.y0));
  const bx1 = Math.max(...sameDir.map((g) => g.x1));
  const by1 = Math.max(...sameDir.map((g) => g.y1));

  const x = Math.max(0, bx0 / imageWidth);
  const y = Math.max(0, by0 / imageHeight);
  const w = Math.max(0.03, (bx1 - bx0 + 1) / imageWidth);
  const h = Math.max(0.02, (by1 - by0 + 1) / imageHeight);

  return {
    id: `baseline-${Math.round(bx0)}-${Math.round(by0)}`,
    tokenText: tokenText.trim(),
    driftPx: Number(signedDrift.toFixed(1)),
    severity: worstAbs >= 3.0 ? "high" : "medium",
    method: "ink-projection",
    box: { x, y, w, h },
    cx: x + w / 2,
    cy: y + h / 2,
  };
}

/**
 * Pure OCR-symbol fallback baseline audit when raw pixels are not supplied
 * (e.g., unit tests or pre-extracted OCR words).
 */
export function auditLineSymbolsBaseline(
  line: OcrLine,
  imageWidth: number,
  imageHeight: number
): BaselineAnomaly | null {
  const numericWords = line.words.filter((w) => /\d/.test(w.text));
  const allSymbols = numericWords
    .flatMap((w) => w.symbols)
    .filter((s) => /[0-9A-Z]/.test(s.text));

  if (allSymbols.length < 3) return null;

  const medY1 = median(allSymbols.map((s) => s.bbox.y1));
  const medH = median(allSymbols.map((s) => s.bbox.y1 - s.bbox.y0));

  let worst = allSymbols[0];
  let worstAbs = 0;
  for (const sym of allSymbols) {
    const abs = Math.abs(sym.bbox.y1 - medY1);
    if (abs > worstAbs) {
      worstAbs = abs;
      worst = sym;
    }
  }

  if (worstAbs < 2.2 || worstAbs / Math.max(1, medH) < 0.07) return null;

  const drift = worst.bbox.y1 - medY1;
  const x = Math.max(0, worst.bbox.x0 / imageWidth);
  const y = Math.max(0, worst.bbox.y0 / imageHeight);
  const w = Math.max(0.03, (worst.bbox.x1 - worst.bbox.x0) / imageWidth);
  const h = Math.max(0.02, (worst.bbox.y1 - worst.bbox.y0) / imageHeight);

  return {
    id: `baseline-sym-${Math.round(worst.bbox.x0)}-${Math.round(worst.bbox.y0)}`,
    tokenText: numericWords.map((w) => w.text).join(" "),
    driftPx: Number(drift.toFixed(1)),
    severity: worstAbs >= 3.0 ? "high" : "medium",
    method: "ocr-symbols",
    box: { x, y, w, h },
    cx: x + w / 2,
    cy: y + h / 2,
  };
}

/**
 * Audits numeric and amount lines for typography baseline misalignment,
 * preferring direct pixel ink-projection when RGBA pixels are available.
 */
export function auditTypographyBaselines(
  lines: OcrLine[],
  imageWidth: number,
  imageHeight: number,
  rgba?: Uint8ClampedArray,
  priorityAmountBbox?: OcrBbox | null
): BaselineAuditResult {
  const anomalies: BaselineAnomaly[] = [];
  let checkedLines = 0;
  let maxDriftPx = 0;

  // Focus on numeric lines (amounts, totals, reference numbers) where splicing happens
  const targetLines = lines.filter((line) => /\d{2,}/.test(line.text));

  for (const line of targetLines) {
    checkedLines++;
    // Isolate the numeric token cluster on the line (e.g., "15,000.00" without "PHP" or "Amount")
    const numericWords = line.words.filter((w) => /\d/.test(w.text));
    if (numericWords.length === 0) continue;

    const clusterBbox: OcrBbox = {
      x0: Math.min(...numericWords.map((w) => w.bbox.x0)),
      y0: Math.min(...numericWords.map((w) => w.bbox.y0)),
      x1: Math.max(...numericWords.map((w) => w.bbox.x1)),
      y1: Math.max(...numericWords.map((w) => w.bbox.y1)),
    };
    const tokenText = numericWords.map((w) => w.text).join(" ");

    const hit = rgba
      ? measureInkGlyphDrift(
          rgba,
          imageWidth,
          imageHeight,
          clusterBbox,
          tokenText
        ) ?? auditLineSymbolsBaseline(line, imageWidth, imageHeight)
      : auditLineSymbolsBaseline(line, imageWidth, imageHeight);

    if (hit) {
      maxDriftPx = Math.max(maxDriftPx, Math.abs(hit.driftPx));
      anomalies.push(hit);
    }
  }

  // Extra safeguard: if priorityAmountBbox was identified and not already caught, run ink check on it
  if (anomalies.length === 0 && priorityAmountBbox && rgba) {
    const hit = measureInkGlyphDrift(
      rgba,
      imageWidth,
      imageHeight,
      priorityAmountBbox,
      "Amount"
    );
    if (hit) {
      maxDriftPx = Math.max(maxDriftPx, Math.abs(hit.driftPx));
      anomalies.push(hit);
    }
  }

  anomalies.sort((a, b) => Math.abs(b.driftPx) - Math.abs(a.driftPx));

  return {
    checkedLines,
    maxDriftPx: Number(maxDriftPx.toFixed(1)),
    anomalies: anomalies.slice(0, 3),
  };
}
