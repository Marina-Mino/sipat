import { describe, expect, it } from "vitest";
import {
  auditTypographyBaselines,
  measureInkGlyphDrift,
} from "../receipt/baselineAudit";
import { auditReceiptText, parsePesoNumber } from "../receipt/receiptValidator";
import type { OcrLine, OcrResult } from "../receipt/types";

function makeOcr(linesText: string[]): OcrResult {
  const lines: OcrLine[] = linesText.map((text, idx) => {
    const y0 = 100 + idx * 44;
    const y1 = y0 + 28;
    const words = text.split(/\s+/).map((w, wi) => ({
      text: w,
      confidence: 95,
      bbox: { x0: 40 + wi * 90, y0, x1: 120 + wi * 90, y1 },
      symbols: w.split("").map((ch, ci) => ({
        text: ch,
        confidence: 95,
        bbox: {
          x0: 40 + wi * 90 + ci * 10,
          y0,
          x1: 48 + wi * 90 + ci * 10,
          y1,
        },
      })),
    }));
    return {
      text,
      confidence: 95,
      bbox: { x0: 40, y0, x1: 480, y1 },
      words,
    };
  });
  return {
    text: linesText.join("\n"),
    lines,
    words: lines.flatMap((l) => l.words),
    elapsedMs: 10,
  };
}

function drawSyntheticDigitRow(
  width: number,
  height: number,
  firstTwoOffsetY: number
): Uint8ClampedArray {
  const rgba = new Uint8ClampedArray(width * height * 4);
  rgba.fill(255); // pure white card background

  // Paint 7 crisp dark digit rectangles ("1 5 0 0 0 0 0") separated by 6px gaps
  const digitW = 12;
  const digitH = 30;
  const baseTop = 40;
  for (let d = 0; d < 7; d++) {
    const x0 = 20 + d * (digitW + 8);
    const y0 = baseTop + (d < 2 ? firstTwoOffsetY : 0);
    for (let y = y0; y < y0 + digitH; y++) {
      for (let x = x0; x < x0 + digitW; x++) {
        const p = (y * width + x) * 4;
        rgba[p] = 15;
        rgba[p + 1] = 23;
        rgba[p + 2] = 42;
        rgba[p + 3] = 255;
      }
    }
  }
  return rgba;
}

describe("PH e-wallet receipt math & typography baseline auditor", () => {
  it("parses formatted PHP / peso currency strings including OCR O->0 noise", () => {
    expect(parsePesoNumber("PHP 15,000.00")).toBe(15000);
    expect(parsePesoNumber("Total Amount Sent ₱ 1,500.00")).toBe(1500);
    expect(parsePesoNumber("Convenience Fee P 0.00")).toBe(0);
    expect(parsePesoNumber("PHP 15,O00.00")).toBe(15000);
  });

  it("flags Amount vs Total mismatch on tampered GCash receipt", () => {
    const ocr = makeOcr([
      "GCash Express Send Receipt",
      "Amount",
      "PHP 15,000.00",
      "Convenience Fee PHP 0.00",
      "Total Amount Sent PHP 1,500.00",
      "Ref No. 4018 729 551042",
      "Dec 14, 2026 2:18 PM",
    ]);

    const res = auditReceiptText(ocr, 540, 820, Date.parse("2026-12-18T00:00:00Z"));
    expect(res.isReceipt).toBe(true);
    expect(res.flavor).toBe("gcash");
    expect(res.amount).toBe(15000);
    expect(res.total).toBe(1500);
    expect(res.findings.some((f) => f.code === "AMOUNT_TOTAL_MISMATCH")).toBe(
      true
    );
  });

  it("passes cleanly with zero findings on an authentic GCash control receipt", () => {
    const ocr = makeOcr([
      "GCash Express Send Receipt",
      "Amount",
      "PHP 1,500.00",
      "Convenience Fee PHP 0.00",
      "Total Amount Sent PHP 1,500.00",
      "Ref No. 4018 729 551042",
      "Dec 14, 2026 2:18 PM",
    ]);

    const res = auditReceiptText(ocr, 540, 820, Date.parse("2026-12-18T00:00:00Z"));
    expect(res.isReceipt).toBe(true);
    expect(res.findings).toEqual([]);
  });

  it("flags malformed GCash reference numbers and impossible dates", () => {
    const ocr = makeOcr([
      "GCash Express Send",
      "PHP 500.00",
      "Total Amount Sent PHP 500.00",
      "Ref No. 4018 72",
      "Feb 31, 2026 1:00 PM",
    ]);

    const res = auditReceiptText(ocr, 540, 820, Date.parse("2026-12-18T00:00:00Z"));
    expect(res.findings.some((f) => f.code === "INVALID_REF_FORMAT")).toBe(true);
    expect(res.findings.some((f) => f.code === "FUTURE_OR_INVALID_DATE")).toBe(
      true
    );
  });

  it("returns isReceipt=false on non-receipt viral social news cards", () => {
    const ocr = makeOcr([
      "METRO DISPATCH",
      "ALL SIM USERS TO GET",
      "PHP 50,000 CASH AID",
      "VIA LINK TOMORROW",
    ]);
    const res = auditReceiptText(ocr, 720, 720);
    expect(res.isReceipt).toBe(false);
    expect(res.findings).toEqual([]);
  });

  it("ink-projection baseline detector flags +4px spliced digits and passes aligned digits", () => {
    const W = 200;
    const H = 120;
    const bbox = { x0: 16, y0: 36, x1: 175, y1: 76 };

    const alignedRgba = drawSyntheticDigitRow(W, H, 0);
    expect(measureInkGlyphDrift(alignedRgba, W, H, bbox, "1,500.00")).toBeNull();

    const shiftedRgba = drawSyntheticDigitRow(W, H, 4);
    const drift = measureInkGlyphDrift(shiftedRgba, W, H, bbox, "15,000.00");
    expect(drift).not.toBeNull();
    expect(drift?.driftPx).toBe(4);
    expect(drift?.severity).toBe("high");
    expect(drift?.method).toBe("ink-projection");
  });

  it("parses real GCash same-line Ref No. and Date without triggering a false Ref error", () => {
    const ocr = makeOcr([
      "GCash",
      "Amount 608.00",
      "Total Amount Sent ₱608.00",
      "Ref No. 4048278962065 Dec 11, 2026 10:36 AM",
    ]);

    const res = auditReceiptText(ocr, 1284, 2505, Date.parse("2026-12-19T00:00:00Z"));
    expect(res.isReceipt).toBe(true);
    expect(res.flavor).toBe("gcash");
    expect(res.amount).toBe(608);
    expect(res.total).toBe(608);
    expect(res.refNo).toBe("4048278962065");
    expect(res.dateText).toBe("Dec 11, 2026 10:36 AM");
    expect(res.findings).toEqual([]);
  });

  it("keeps far-apart left Ref No. and right Date columns isolated in baseline audit", () => {
    const refWord = {
      text: "4048278962065",
      confidence: 95,
      bbox: { x0: 140, y0: 1200, x1: 520, y1: 1236 },
      symbols: "4048278962065".split("").map((ch, i) => ({
        text: ch,
        confidence: 95,
        bbox: { x0: 140 + i * 28, y0: 1200, x1: 164 + i * 28, y1: 1236 },
      })),
    };
    const dateTimeWord = {
      text: "10:36",
      confidence: 95,
      bbox: { x0: 980, y0: 1206, x1: 1120, y1: 1244 },
      symbols: "10:36".split("").map((ch, i) => ({
        text: ch,
        confidence: 95,
        bbox: { x0: 980 + i * 24, y0: 1206, x1: 1000 + i * 24, y1: 1244 },
      })),
    };
    const line: OcrLine = {
      text: "Ref No. 4048278962065 Dec 11, 2026 10:36 AM",
      confidence: 95,
      bbox: { x0: 100, y0: 1200, x1: 1180, y1: 1244 },
      words: [refWord, dateTimeWord],
    };

    const audit = auditTypographyBaselines([line], 1284, 2505);
    expect(audit.anomalies).toEqual([]);
  });

  it("ignores curved-glyph overshoot (opposite top/bottom shifts) and flags rigid +4px vertical splices", () => {
    const ocr = makeOcr(["PHP 15,000.00"]);
    const amountWord = ocr.lines[0].words[1];

    // Curved overshoot on digit "0": extends 3px higher at top AND 3px lower at bottom (opposite signs)
    amountWord.symbols[3].bbox.y0 -= 3;
    amountWord.symbols[3].bbox.y1 += 3;
    expect(auditTypographyBaselines(ocr.lines, 540, 820).anomalies).toEqual([]);

    // Genuine rigid vertical splice: BOTH y0 and y1 shift downward by +4px on leading digits "1", "5"
    amountWord.symbols[0].bbox.y0 += 4;
    amountWord.symbols[0].bbox.y1 += 4;
    amountWord.symbols[1].bbox.y0 += 4;
    amountWord.symbols[1].bbox.y1 += 4;

    const audit = auditTypographyBaselines(ocr.lines, 540, 820);
    expect(audit.anomalies.length).toBe(1);
    expect(audit.anomalies[0].driftPx).toBe(4);
  });

  it("handles GCash Bank Transfer / InstaPay refs, GForest/Balance lines, glued ₱ OCR misreads, and day-first dates", () => {
    const ocr = makeOcr([
      "GCash Send to Bank (InstaPay)",
      "Amount 1,500.00",
      "Convenience Fee 15.00",
      "Total Amount Sent F1,515.00",
      "Remaining Balance PHP 12,485.00",
      "GForest Energy 12.50",
      "Ref No. BDO20261211998812 11 Dec 2026 10:36 AM",
    ]);

    const res = auditReceiptText(ocr, 1284, 2505, Date.parse("2026-12-19T00:00:00Z"));
    expect(res.isReceipt).toBe(true);
    expect(res.flavor).toBe("gcash");
    expect(res.amount).toBe(1500);
    expect(res.fee).toBe(15);
    expect(res.total).toBe(1515);
    expect(res.refNo).toBe("BDO20261211998812");
    expect(res.dateText).toBe("11 Dec 2026 10:36 AM");
    expect(res.findings).toEqual([]);
  });

  it("recognizes SeaBank / GoTyme whole-peso receipts with No fee", () => {
    const ocr = makeOcr([
      "SeaBank InstaPay Transfer",
      "Amount PHP 500",
      "Transfer Fee No fee",
      "Total PHP 500",
      "Reference ID SB4918204731",
    ]);

    const res = auditReceiptText(ocr, 1080, 2400, Date.parse("2026-12-19T00:00:00Z"));
    expect(res.isReceipt).toBe(true);
    expect(res.amount).toBe(500);
    expect(res.fee).toBe(0);
    expect(res.total).toBe(500);
    expect(res.refNo).toBe("SB4918204731");
    expect(res.findings).toEqual([]);
  });

  it("flags synthetic sequential or repeated placeholder reference numbers", () => {
    const seqOcr = makeOcr([
      "GCash Express Send Receipt",
      "Amount PHP 5,000.00",
      "Total Amount Sent PHP 5,000.00",
      "Ref No. 1234567890123",
    ]);
    const seqRes = auditReceiptText(seqOcr, 540, 820, Date.parse("2026-12-19T00:00:00Z"));
    expect(seqRes.findings.some((f) => f.code === "INVALID_REF_FORMAT")).toBe(true);

    const zerosOcr = makeOcr([
      "Maya Transfer",
      "Amount PHP 5,000.00",
      "Total PHP 5,000.00",
      "Reference ID 000000000000",
    ]);
    const zerosRes = auditReceiptText(zerosOcr, 540, 820, Date.parse("2026-12-19T00:00:00Z"));
    expect(zerosRes.findings.some((f) => f.code === "INVALID_REF_FORMAT")).toBe(true);
  });

  it("flags AI-like per-digit height warping across a uniform numeric string", () => {
    const W = 220;
    const H = 120;
    const rgba = new Uint8ClampedArray(W * H * 4);
    rgba.fill(255);
    const bbox = { x0: 14, y0: 32, x1: 190, y1: 78 };

    // Paint 7 aligned digits where digit #3 is unnaturally warped 8px shorter (27% height drop)
    const digitW = 12;
    const baseBottom = 70;
    for (let d = 0; d < 7; d++) {
      const x0 = 20 + d * (digitW + 8);
      const h = d === 3 ? 21 : 30;
      const y0 = baseBottom - h;
      for (let y = y0; y < baseBottom; y++) {
        for (let x = x0; x < x0 + digitW; x++) {
          const p = (y * W + x) * 4;
          rgba[p] = 15;
          rgba[p + 1] = 23;
          rgba[p + 2] = 42;
          rgba[p + 3] = 255;
        }
      }
    }

    const warpHit = measureInkGlyphDrift(rgba, W, H, bbox, "4048278");
    expect(warpHit).not.toBeNull();
    expect(warpHit?.severity).toBe("medium");
    expect(Math.abs(warpHit?.driftPx ?? 0)).toBeGreaterThanOrEqual(7);
  });

  it("rejoins wide-tracked Canva OCR digit splits like '£50 0.00' as PHP 500.00", () => {
    expect(parsePesoNumber("Total Amount Sent £50 0.00", true)).toBe(500);
    const ocr = makeOcr([
      "Sent via GCash",
      "Amount 608.00",
      "Total Amount Sent £50 0.00",
      "Ref No. 4048278962065 Dec 11, 2026 10:36 AM",
    ]);
    const res = auditReceiptText(ocr, 1049, 2048, Date.parse("2026-12-24T00:00:00Z"));
    expect(res.amount).toBe(608);
    expect(res.total).toBe(500);
    expect(res.findings.some((f) => f.code === "AMOUNT_TOTAL_MISMATCH")).toBe(true);
  });
});
