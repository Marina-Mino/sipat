import type { NormalizedBox } from "../forensics/types";
import type {
  OcrBbox,
  OcrLine,
  OcrResult,
  ReceiptAuditResult,
  ReceiptFinding,
  ReceiptFlavor,
} from "./types";

function normalizeBox(
  bbox: OcrBbox,
  width: number,
  height: number
): NormalizedBox {
  const x = Math.max(0, Math.min(1, bbox.x0 / width));
  const y = Math.max(0, Math.min(1, bbox.y0 / height));
  const w = Math.max(0.02, Math.min(1 - x, (bbox.x1 - bbox.x0) / width));
  const h = Math.max(0.015, Math.min(1 - y, (bbox.y1 - bbox.y0) / height));
  return { x, y, w, h };
}

/**
 * Extracts a numeric peso amount from a line of OCR text, normalizing common
 * OCR currency prefix misreads (PHP, ₱, Php, P, E) and O->0 inside numbers.
 */
export function parsePesoNumber(raw: string): number | null {
  const cleaned = raw
    .replace(/(?:PHP|Php|php|₱|£|P(?=\s*\d))/g, " ")
    .replace(/(?<=[\d,.])[Oo](?=[\d,.])/g, "0")
    .replace(/\s*,\s*/g, ",")
    .replace(/\s*\.\s*/g, ".");

  // Match formatted currency values like 15,000.00 or 1500.00 or 0.00
  const matches = cleaned.match(/\b\d{1,3}(?:,\d{3})*(?:\.\d{2})\b|\b\d+(?:\.\d{2})\b/g);
  if (!matches || matches.length === 0) return null;

  // Take the rightmost currency number on the line (label on left, value on right)
  const candidate = matches[matches.length - 1].replace(/,/g, "");
  const parsed = Number.parseFloat(candidate);
  return Number.isFinite(parsed) ? parsed : null;
}

function detectFlavor(fullText: string): {
  isReceipt: boolean;
  flavor: ReceiptFlavor;
} {
  const lower = fullText.toLowerCase();
  const hasGcash =
    lower.includes("gcash") ||
    lower.includes("express send") ||
    lower.includes("total amount sent") ||
    (lower.includes("send money") && lower.includes("ref"));
  if (hasGcash) return { isReceipt: true, flavor: "gcash" };

  const hasMaya =
    lower.includes("maya") ||
    lower.includes("paymaya") ||
    (lower.includes("reference id") && lower.includes("php"));
  if (hasMaya) return { isReceipt: true, flavor: "maya" };

  const genericReceiptSignals = [
    /\btotal\b/i.test(fullText),
    /\bamount\b/i.test(fullText),
    /\bref(?:erence)?\b|\btransaction\s*id\b/i.test(fullText),
    /\bphp\b|₱|\d+\.\d{2}/i.test(fullText),
  ].filter(Boolean).length;

  return {
    isReceipt: genericReceiptSignals >= 3,
    flavor: "generic",
  };
}

function parseRefNumber(lines: OcrLine[]): {
  refNo: string | null;
  bbox: OcrBbox | null;
} {
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (/ref(?:erence)?\s*(?:no\.?|id|#)?|transaction\s*id/i.test(line.text)) {
      // Strip trailing same-line date/time text (real GCash puts "Ref No. 4048278962065  Dec 11, 2026" on one row)
      const beforeDate = line.text.split(
        /\b(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)[a-z]*\.?\b/i
      )[0];

      // 1. Prefer pure digit reference runs (supports spaced GCash format "4018 729 551042" and unspaced "4048278962065")
      const numericMatch = beforeDate.match(
        /(?:ref(?:erence)?\s*(?:no\.?|id|#)?|transaction\s*id)[:\s#-]*(\d[\d\s-]{5,18}\d)/i
      );
      if (numericMatch) {
        return { refNo: numericMatch[1].trim(), bbox: line.bbox };
      }

      // 2. Fallback for alphanumeric Reference IDs (e.g., Maya) without grabbing trailing words
      const alphaMatch = beforeDate.match(
        /(?:ref(?:erence)?\s*(?:no\.?|id|#)?|transaction\s*id)[:\s#-]*([A-Z0-9][A-Z0-9-]{7,20})/i
      );
      if (alphaMatch && /\d{4,}/.test(alphaMatch[1])) {
        return { refNo: alphaMatch[1].trim(), bbox: line.bbox };
      }

      // 3. Check immediately following line if label and value are stacked
      const next = lines[i + 1];
      if (next) {
        const nextClean = next.text
          .split(/\b(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)[a-z]*\.?\b/i)[0]
          .trim();
        if (/^\d[\d\s-]{7,18}\d$/.test(nextClean) || /^[A-Z0-9-]{8,20}$/i.test(nextClean)) {
          return { refNo: nextClean, bbox: next.bbox };
        }
      }
    }
  }
  return { refNo: null, bbox: null };
}

function parseDateLine(lines: OcrLine[]): {
  dateText: string | null;
  parsed: Date | null;
  isInvalidCalendar: boolean;
  bbox: OcrBbox | null;
} {
  const monthRe =
    /\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)[a-z]*\.?\s+(\d{1,2}),?\s+(\d{4})(?:[\s,]+(\d{1,2}:\d{2}(?:\s*[AP]M)?))?/i;

  for (const line of lines) {
    const m = line.text.match(monthRe);
    if (m) {
      const dateText = m[0].trim();
      const day = Number.parseInt(m[2], 10);
      const year = Number.parseInt(m[3], 10);
      const parsed = new Date(`${m[1]} ${day}, ${year}`);
      // Detect impossible calendar dates like Feb 31 (JS rolls them over to March)
      const isInvalidCalendar =
        Number.isNaN(parsed.getTime()) ||
        parsed.getDate() !== day ||
        parsed.getFullYear() !== year;
      return {
        dateText,
        parsed: isInvalidCalendar ? null : parsed,
        isInvalidCalendar,
        bbox: line.bbox,
      };
    }
  }
  return { dateText: null, parsed: null, isInvalidCalendar: false, bbox: null };
}

/**
 * Deterministic PH e-wallet receipt validator (GCash / Maya / Mobile Wallet).
 * Parses Amount, Fee, Total, Reference Number, and Date from local OCR lines
 * and applies exact arithmetic and syntax checks with zero LLM guesswork.
 */
export function auditReceiptText(
  ocr: OcrResult,
  imageWidth: number,
  imageHeight: number,
  nowMs = Date.now()
): ReceiptAuditResult {
  const { isReceipt, flavor } = detectFlavor(ocr.text);
  const findings: ReceiptFinding[] = [];

  if (!isReceipt) {
    return {
      isReceipt: false,
      flavor: "generic",
      amount: null,
      fee: null,
      total: null,
      refNo: null,
      dateText: null,
      amountLineBbox: null,
      findings: [],
    };
  }

  let amount: number | null = null;
  let amountLineBbox: OcrBbox | null = null;
  let fee: number | null = null;
  let total: number | null = null;
  let totalBbox: OcrBbox | null = null;

  for (let i = 0; i < ocr.lines.length; i++) {
    const line = ocr.lines[i];
    const lower = line.text.toLowerCase();

    if (/\btotal\b/i.test(lower)) {
      const val = parsePesoNumber(line.text);
      if (val !== null) {
        total = val;
        totalBbox = line.bbox;
      } else if (ocr.lines[i + 1]) {
        const nextVal = parsePesoNumber(ocr.lines[i + 1].text);
        if (nextVal !== null) {
          total = nextVal;
          totalBbox = ocr.lines[i + 1].bbox;
        }
      }
      continue;
    }

    if (/\bfee\b|\bcharge\b/i.test(lower)) {
      if (/\bfree\b/i.test(lower)) {
        fee = 0;
      } else {
        const val = parsePesoNumber(line.text);
        if (val !== null) fee = val;
      }
      continue;
    }

    if (/\bamount\b/i.test(lower) && !/\btotal\b/i.test(lower)) {
      const val = parsePesoNumber(line.text);
      if (val !== null && amount === null) {
        amount = val;
        amountLineBbox = line.bbox;
      } else if (ocr.lines[i + 1] && amount === null) {
        const nextVal = parsePesoNumber(ocr.lines[i + 1].text);
        if (nextVal !== null) {
          amount = nextVal;
          amountLineBbox = ocr.lines[i + 1].bbox;
        }
      }
      continue;
    }

    // Hero top-line currency amount (e.g., "PHP 15,000.00" or "₱ 15,000.00")
    if (
      amount === null &&
      /(?:PHP|Php|₱)\s*[\d,.]+\.\d{2}/i.test(line.text) &&
      !/\btotal\b|\bfee\b/i.test(lower)
    ) {
      const val = parsePesoNumber(line.text);
      if (val !== null) {
        amount = val;
        amountLineBbox = line.bbox;
      }
    }
  }

  // Fallback: if we have multiple standalone currency lines and Amount wasn't labeled,
  // treat the first prominent top-half currency figure as Amount
  if (amount === null) {
    for (const line of ocr.lines) {
      if (line.bbox.y0 < imageHeight * 0.52) {
        const val = parsePesoNumber(line.text);
        if (val !== null && val > 0 && !/\btotal\b|\bfee\b/i.test(line.text)) {
          amount = val;
          amountLineBbox = line.bbox;
          break;
        }
      }
    }
  }

  // 1. Arithmetic Integrity Check: Amount + Fee === Total
  if (amount !== null && total !== null) {
    const expectedTotal = amount + (fee ?? 0);
    if (Math.abs(expectedTotal - total) > 0.01) {
      const box = amountLineBbox ?? totalBbox;
      findings.push({
        id: "receipt-math-mismatch",
        code: "AMOUNT_TOTAL_MISMATCH",
        severity: "high",
        detail: `₱${amount.toLocaleString("en-PH", {
          minimumFractionDigits: 2,
          maximumFractionDigits: 2,
        })} vs ₱${total.toLocaleString("en-PH", {
          minimumFractionDigits: 2,
          maximumFractionDigits: 2,
        })}`,
        box: box ? normalizeBox(box, imageWidth, imageHeight) : undefined,
      });
    }
  }

  // 2. Reference Number Format Check (GCash uses 13-digit numeric Ref No.)
  const { refNo, bbox: refBbox } = parseRefNumber(ocr.lines);
  if (refNo && flavor === "gcash") {
    const compact = refNo.replace(/[\s-]/g, "");
    const isValidGcashRef = /^\d{13}$/.test(compact);
    if (!isValidGcashRef) {
      findings.push({
        id: "receipt-ref-invalid",
        code: "INVALID_REF_FORMAT",
        severity: "medium",
        detail: `Expected 13 digits, got "${refNo}" (${compact.length} chars)`,
        box: refBbox ? normalizeBox(refBbox, imageWidth, imageHeight) : undefined,
      });
    }
  }

  // 3. Timestamp Sanity Check (impossible calendar date or >24h in future)
  const { dateText, parsed: parsedDate, isInvalidCalendar, bbox: dateBbox } =
    parseDateLine(ocr.lines);
  if (dateText) {
    const isFuture =
      parsedDate !== null && parsedDate.getTime() > nowMs + 86_400_000;
    if (isInvalidCalendar || isFuture) {
      findings.push({
        id: "receipt-date-invalid",
        code: "FUTURE_OR_INVALID_DATE",
        severity: "medium",
        detail: isInvalidCalendar
          ? `Impossible calendar date: ${dateText}`
          : `Timestamp is in the future: ${dateText}`,
        box: dateBbox ? normalizeBox(dateBbox, imageWidth, imageHeight) : undefined,
      });
    }
  }

  return {
    isReceipt,
    flavor,
    amount,
    fee,
    total,
    refNo,
    dateText,
    amountLineBbox,
    findings,
  };
}
