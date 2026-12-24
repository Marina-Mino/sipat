import type {
  BaselineAnomaly,
  BaselineAuditResult,
  OcrBbox,
  OcrLine,
  OcrWord,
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
 * Pixel-level connected-column ink projection inside a contiguous numeric token.
 * To prevent false positives on real 3x Retina phone screenshots (font hinting,
 * smaller decimal sizes, or currency glyphs), this requires a genuine rigid
 * vertical translation where BOTH the glyph's bottom (y1) AND top (y0) shift in
 * the same direction by >= max(2.6px, 11% of glyph cap height).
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

  const colMinY = new Int32Array(rw).fill(-1);
  const colMaxY = new Int32Array(rw).fill(-1);

  for (let dx = 0; dx < rw; dx++) {
    const x = rx0 + dx;
    for (let dy = 0; dy < rh; dy++) {
      const y = ry0 + dy;
      const p = (y * imageWidth + x) * 4;
      const luma = 0.299 * rgba[p] + 0.587 * rgba[p + 1] + 0.114 * rgba[p + 2];
      const contrast = darkOnLight ? bgLuma - luma : luma - bgLuma;
      if (contrast > 56) {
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

  if (rawGlyphs.length < 4) return null;

  // Exclude punctuation (commas, periods, masked dots) and ignore a leading currency symbol (₱ / P)
  const maxHeight = Math.max(...rawGlyphs.map((g) => g.height));
  let fullGlyphs = rawGlyphs.filter((g) => g.height >= maxHeight * 0.65);
  if (/^[₱P£¥€FEBR]/i.test(tokenText.trim()) && fullGlyphs.length >= 5) {
    fullGlyphs = fullGlyphs.slice(1);
  }
  if (fullGlyphs.length < 4) return null;

  const medBottom = median(fullGlyphs.map((g) => g.y1));
  const medTop = median(fullGlyphs.map((g) => g.y0));
  const medHeight = median(fullGlyphs.map((g) => g.height));

  // Scale minimum vertical drift to glyph cap height (prevents 2-3px Retina hinting noise)
  const minShiftPx = Math.max(2.6, medHeight * 0.095);

  // Require rigid vertical shift: BOTH top (y0) and bottom (y1) shifted in the same direction
  const shifted = fullGlyphs.filter((g) => {
    const dBottom = g.y1 - medBottom;
    const dTop = g.y0 - medTop;
    return (
      Math.abs(dBottom) >= minShiftPx &&
      Math.abs(dTop) >= minShiftPx * 0.65 &&
      Math.sign(dBottom) === Math.sign(dTop)
    );
  });

  if (shifted.length === 0) {
    // Secondary AI typography check: detect unnatural per-digit height warping
    // across a uniform purely-numeric string (e.g. AI-hallucinated 13-digit Ref No.).
    // Strictly skips alphanumeric Ref IDs with mixed-case letters (x-height != cap height)
    // and excludes trailing 2 decimal cents so styled smaller ".00" never false-positives.
    const trimmedTok = tokenText.trim();
    const isPurelyNumericToken =
      /^(?:(?:PHP|Php|₱|£|¥|€|[PFEBR])\s*)?[\d,.\s-]+$/.test(trimmedTok) &&
      !/[a-z]/.test(trimmedTok.replace(/^(?:PHP|Php)/, ""));
    const bodyGlyphs = /\.\d{2}$/.test(trimmedTok)
      ? fullGlyphs.slice(0, -2)
      : fullGlyphs;
    if (isPurelyNumericToken && bodyGlyphs.length >= 5) {
      const bodyMedH = median(bodyGlyphs.map((g) => g.height));
      const minH = Math.min(...bodyGlyphs.map((g) => g.height));
      const maxH = Math.max(...bodyGlyphs.map((g) => g.height));
      const spreadH = maxH - minH;
      if (spreadH >= Math.max(4, bodyMedH * 0.22)) {
        let outlier = bodyGlyphs[0];
        let worstDelta = Math.abs(outlier.height - bodyMedH);
        for (const g of bodyGlyphs) {
          const d = Math.abs(g.height - bodyMedH);
          if (d > worstDelta) {
            worstDelta = d;
            outlier = g;
          }
        }
        const x = Math.max(0, outlier.x0 / imageWidth);
        const y = Math.max(0, outlier.y0 / imageHeight);
        const w = Math.max(0.03, (outlier.x1 - outlier.x0 + 1) / imageWidth);
        const h = Math.max(0.02, (outlier.y1 - outlier.y0 + 1) / imageHeight);
        return {
          id: `baseline-warp-${Math.round(outlier.x0)}-${Math.round(outlier.y0)}`,
          tokenText: tokenText.trim(),
          driftPx: Number((outlier.height - bodyMedH).toFixed(1)),
          severity: "medium",
          method: "ink-projection",
          box: { x, y, w, h },
          cx: x + w / 2,
          cy: y + h / 2,
        };
      }
    }
    return null;
  }

  let worst = shifted[0];
  let worstAbs = Math.abs(worst.y1 - medBottom);
  for (const g of shifted) {
    const abs = Math.abs(g.y1 - medBottom);
    if (abs > worstAbs) {
      worstAbs = abs;
      worst = g;
    }
  }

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
    severity: worstAbs >= Math.max(3.2, medHeight * 0.12) ? "high" : "medium",
    method: "ink-projection",
    box: { x, y, w, h },
    cx: x + w / 2,
    cy: y + h / 2,
  };
}

/**
 * Pure OCR-symbol fallback baseline audit for a single contiguous numeric token.
 */
export function auditWordSymbolsBaseline(
  word: OcrWord,
  imageWidth: number,
  imageHeight: number
): BaselineAnomaly | null {
  const digitSymbols = word.symbols.filter((s) => /\d/.test(s.text));
  if (digitSymbols.length < 4) return null;

  const medY1 = median(digitSymbols.map((s) => s.bbox.y1));
  const medY0 = median(digitSymbols.map((s) => s.bbox.y0));
  const medH = median(digitSymbols.map((s) => s.bbox.y1 - s.bbox.y0));
  const minShiftPx = Math.max(2.6, medH * 0.095);

  let worst: (typeof digitSymbols)[number] | null = null;
  let worstAbs = 0;
  for (const sym of digitSymbols) {
    const dBottom = sym.bbox.y1 - medY1;
    const dTop = sym.bbox.y0 - medY0;
    if (
      Math.abs(dBottom) >= minShiftPx &&
      Math.abs(dTop) >= minShiftPx * 0.65 &&
      Math.sign(dBottom) === Math.sign(dTop) &&
      Math.abs(dBottom) > worstAbs
    ) {
      worstAbs = Math.abs(dBottom);
      worst = sym;
    }
  }

  if (!worst) return null;

  const drift = worst.bbox.y1 - medY1;
  const x = Math.max(0, worst.bbox.x0 / imageWidth);
  const y = Math.max(0, worst.bbox.y0 / imageHeight);
  const w = Math.max(0.03, (worst.bbox.x1 - worst.bbox.x0) / imageWidth);
  const h = Math.max(0.02, (worst.bbox.y1 - worst.bbox.y0) / imageHeight);

  return {
    id: `baseline-sym-${Math.round(worst.bbox.x0)}-${Math.round(worst.bbox.y0)}`,
    tokenText: word.text.trim(),
    driftPx: Number(drift.toFixed(1)),
    severity: worstAbs >= Math.max(3.2, medH * 0.12) ? "high" : "medium",
    method: "ocr-symbols",
    box: { x, y, w, h },
    cx: x + w / 2,
    cy: y + h / 2,
  };
}

const NON_FINANCIAL_BASELINE_LINE_RE =
  /\b(?:gforest|gco[2z]e|co2|carbon|footprint|battery|wifi|5g|4g|lte|download|share\s+receipt|available\s+bal|remaining|rewards?|points|cashback)\b/i;

const FINANCIAL_OR_REF_LINE_RE =
  /\b(?:amount|total|fee|charge|ref(?:erence)?|transaction|sent|paid|php)\b|₱/i;

function isNonFinancialNumericToken(text: string): boolean {
  const trimmed = text.trim();
  if (/[•*+%]/.test(trimmed)) return true;
  if (/^\d{1,2}:\d{2}/.test(trimmed)) return true;
  if (/^20\d{2}$/.test(trimmed)) return true;
  if (/^\d{4}[/-]\d{1,2}[/-]\d{1,2}$/.test(trimmed) || /^\d{1,2}[/-]\d{1,2}[/-]\d{2,4}$/.test(trimmed)) {
    return true;
  }
  // Unit-suffixed measurements like "279g", "5G", "12MB", "459g" (lowercase descenders like 'g' misread as '9')
  if (/\d+[a-zA-Z]{1,3}$/.test(trimmed) && !/^(?:PHP|Php|₱)/i.test(trimmed)) {
    return true;
  }
  return false;
}

/**
 * Audits numeric token clusters (amounts like "15,000.00" or Ref numbers like
 * "4048278962065"). Adjacent same-column numeric fragments (e.g. a shifted "15"
 * split from ",000.00" or spaced GCash Ref groups) are clustered ONLY when their
 * horizontal gap is narrow (<= 1.4x glyph height), so left/right receipt columns
 * (like Ref No. vs. Date) never collide.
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

  for (const line of lines) {
    // Skip phone OS status bar (clock, 5G, battery icons) and bottom home/action bar chrome
    const lineCenterY = (line.bbox.y0 + line.bbox.y1) * 0.5;
    if (
      imageHeight >= 400 &&
      (lineCenterY < imageHeight * 0.065 || lineCenterY > imageHeight * 0.9)
    ) {
      continue;
    }

    // Skip phone number rows (+63, 09xx, masked dots) and eco/reward banner lines (e.g. "279g (gCO2e)")
    if (
      /\+63|\b09\d{2}[\s.-]*\d{3}|[•*]{2,}/.test(line.text) ||
      NON_FINANCIAL_BASELINE_LINE_RE.test(line.text)
    ) {
      continue;
    }

    const isLabeledFinancialLine = FINANCIAL_OR_REF_LINE_RE.test(line.text);

    // Collect numeric words on the line (excluding date/time/phone/unit tokens)
    const rawNumericWords = line.words
      .filter((w) => /\d/.test(w.text) && !isNonFinancialNumericToken(w.text))
      .sort((a, b) => a.bbox.x0 - b.bbox.x0);
    if (rawNumericWords.length === 0) continue;

    // Group horizontally adjacent numeric words within the same column
    const clusters: OcrWord[][] = [];
    for (const w of rawNumericWords) {
      const prevCluster = clusters[clusters.length - 1];
      if (prevCluster) {
        const prev = prevCluster[prevCluster.length - 1];
        const refH = Math.max(
          10,
          (prev.bbox.y1 - prev.bbox.y0 + (w.bbox.y1 - w.bbox.y0)) / 2
        );
        const gap = w.bbox.x0 - prev.bbox.x1;
        if (gap <= refH * 1.4) {
          prevCluster.push(w);
          continue;
        }
      }
      clusters.push([w]);
    }

    let lineChecked = false;
    for (const cluster of clusters) {
      const joinedText = cluster.map((w) => w.text).join(" ");
      const totalDigits = joinedText.replace(/\D/g, "").length;
      if (totalDigits < 4) continue;

      // Require clusters on unlabeled lines to look like formatted money (1,000 / 500.00) or >=6-digit Ref IDs
      // so random 4-5 digit OCR noise (e.g. "279g" -> "2799", timestamps) never false-flags.
      const looksFormattedMoney = /[.,]\d{2,3}\b|₱|PHP/i.test(joinedText);
      if (!isLabeledFinancialLine && !looksFormattedMoney && totalDigits < 6) {
        continue;
      }

      lineChecked = true;
      const mergedWord: OcrWord = {
        text: joinedText,
        confidence:
          cluster.reduce((acc, w) => acc + w.confidence, 0) / cluster.length,
        bbox: {
          x0: Math.min(...cluster.map((w) => w.bbox.x0)),
          y0: Math.min(...cluster.map((w) => w.bbox.y0)),
          x1: Math.max(...cluster.map((w) => w.bbox.x1)),
          y1: Math.max(...cluster.map((w) => w.bbox.y1)),
        },
        symbols: cluster.flatMap((w) => w.symbols),
      };

      // Trim leading currency symbols from the crop bbox when symbol bboxes exist
      let targetBbox = mergedWord.bbox;
      let targetText = mergedWord.text;
      const digitSyms = mergedWord.symbols.filter((s) => /[\d,.]/.test(s.text));
      if (digitSyms.length >= 4) {
        targetBbox = {
          x0: Math.min(...digitSyms.map((s) => s.bbox.x0)),
          y0: Math.min(...digitSyms.map((s) => s.bbox.y0)),
          x1: Math.max(...digitSyms.map((s) => s.bbox.x1)),
          y1: Math.max(...digitSyms.map((s) => s.bbox.y1)),
        };
        targetText = digitSyms.map((s) => s.text).join("");
      }

      const hit = rgba
        ? measureInkGlyphDrift(
            rgba,
            imageWidth,
            imageHeight,
            targetBbox,
            targetText
          )
        : auditWordSymbolsBaseline(mergedWord, imageWidth, imageHeight);

      if (hit) {
        maxDriftPx = Math.max(maxDriftPx, Math.abs(hit.driftPx));
        anomalies.push(hit);
      }
    }

    if (lineChecked) checkedLines++;
  }

  // Fallback only if OCR didn't segment individual words on the priority amount line
  if (anomalies.length === 0 && priorityAmountBbox && rgba && checkedLines === 0) {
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
