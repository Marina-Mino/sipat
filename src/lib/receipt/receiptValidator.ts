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
 * OCR currency prefix misreads (PHP, ₱, Php, P, F, E, B, R, £, ¥) and O->0 inside numbers.
 */
export function parsePesoNumber(
  raw: string,
  allowWholeInteger = false
): number | null {
  const hasExplicitCurrency = /(?:PHP|Php|php|₱|£|¥|€)/.test(raw);
  const cleaned = raw
    .replace(/(?:PHP|Php|php|₱|£|¥|€)/g, " ")
    // Strip single standalone uppercase letter glued to digits (common Tesseract ₱ misreads: P, F, E, B, R)
    .replace(/(?<![A-Za-z0-9])[PFEBR](?=\s*\d)/g, " ")
    .replace(/(?<=[\d,.])[Oo](?=[\d,.])/g, "0")
    .replace(/\s*,\s*/g, ",")
    .replace(/\s*\.\s*/g, ".")
    // Rejoin wide-tracked OCR split like "50 0.00" -> "500.00" (seen on Canva display fonts)
    .replace(/(\d) (\d{1,2}\.\d{2})\b/g, "$1$2");

  // 1. Prefer formatted decimal currency values like 15,000.00 or 608.00 or 0.00
  const decimalMatches = cleaned.match(
    /\b\d{1,3}(?:,\d{3})*(?:\.\d{2})\b|\b\d+(?:\.\d{2})\b/g
  );
  if (decimalMatches && decimalMatches.length > 0) {
    const candidate = decimalMatches[decimalMatches.length - 1].replace(/,/g, "");
    const parsed = Number.parseFloat(candidate);
    return Number.isFinite(parsed) ? parsed : null;
  }

  // 2. Optional whole-peso fallback (e.g., "₱1,500" or "PHP 500" without ".00")
  if (allowWholeInteger || hasExplicitCurrency) {
    const intMatches = cleaned.match(/\b\d{1,3}(?:,\d{3})+\b|\b\d{1,6}\b/g);
    if (intMatches && intMatches.length > 0) {
      for (let i = intMatches.length - 1; i >= 0; i--) {
        const rawTok = intMatches[i];
        const parsed = Number.parseFloat(rawTok.replace(/,/g, ""));
        // Skip bare 4-digit calendar years when no explicit currency symbol is on the line
        if (
          !hasExplicitCurrency &&
          !rawTok.includes(",") &&
          parsed >= 2015 &&
          parsed <= 2035
        ) {
          continue;
        }
        if (Number.isFinite(parsed)) return parsed;
      }
    }
  }

  return null;
}

function detectFlavor(fullText: string): {
  isReceipt: boolean;
  flavor: ReceiptFlavor;
} {
  const lower = fullText.toLowerCase();

  // Explicit GCash sender-app phrasing takes priority when the receipt is FROM GCash
  const hasExplicitGcashSender =
    lower.includes("sent via gcash") ||
    lower.includes("express send") ||
    lower.includes("total amount sent") ||
    /\bgcash\s+(?:express|receipt|send\s+money)\b/i.test(fullText);
  if (hasExplicitGcashSender) return { isReceipt: true, flavor: "gcash" };

  // Check explicit non-GCash sender apps BEFORE generic "gcash" substring so a Maya/SeaBank/BPI
  // InstaPay transfer sent *to* a GCash account is never misclassified as a GCash Express Send receipt
  const hasMaya =
    /\b(?:maya|paymaya)\b/i.test(fullText) ||
    (lower.includes("reference id") &&
      !lower.includes("gcash") &&
      (lower.includes("php") || fullText.includes("₱")));
  if (hasMaya) return { isReceipt: true, flavor: "maya" };

  const hasPhBankBrand =
    /\b(?:gotyme|seabank|maribank|bdo|bpi|unionbank|metrobank|landbank|chinabank|rcbc|instapay|pesonet|qr\s*ph|shopeepay|grabpay)\b/i.test(
      fullText
    );
  const genericReceiptSignals = [
    /\btotal\b/i.test(fullText),
    /\bamount\b/i.test(fullText),
    /\bref(?:erence)?\b|\btransaction\s*id\b/i.test(fullText),
    /\bphp\b|₱|\d+\.\d{2}/i.test(fullText),
  ].filter(Boolean).length;

  if (hasPhBankBrand && genericReceiptSignals >= 2) {
    return { isReceipt: true, flavor: "generic" };
  }

  if (
    lower.includes("gcash") ||
    (lower.includes("send money") && lower.includes("ref"))
  ) {
    return { isReceipt: true, flavor: "gcash" };
  }

  return {
    isReceipt: genericReceiptSignals >= 3,
    flavor: "generic",
  };
}

const EXACT_MONTH_TOKEN =
  "(?:January|February|March|April|May|June|July|August|September|October|November|December|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sept|Sep|Oct|Nov|Dec)";

const MONTH_SPLIT_RE = new RegExp(
  `(?:\\b\\d{1,2}\\s+)?\\b${EXACT_MONTH_TOKEN}\\.?\\b`,
  "i"
);

function parseRefNumber(lines: OcrLine[]): {
  refNo: string | null;
  bbox: OcrBbox | null;
} {
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (/ref(?:erence)?\s*(?:no\.?|id|#)?|transaction\s*id/i.test(line.text)) {
      // Strip trailing same-line date/time text ("Ref No. 4048278962065  Dec 11, 2026" or "11 Dec 2026")
      const beforeDate = line.text.split(MONTH_SPLIT_RE)[0];

      // 1. Prefer pure digit reference runs (supports spaced "4018 729 551042" and unspaced "4048278962065")
      const numericMatch = beforeDate.match(
        /(?:ref(?:erence)?\s*(?:no\.?|id|#)?|transaction\s*id)[:\s#-]*(\d[\d\s-]{5,22}\d)/i
      );
      if (numericMatch) {
        return { refNo: numericMatch[1].trim(), bbox: line.bbox };
      }

      // 2. Fallback for alphanumeric Reference IDs (Maya, Bank Transfer, Pay Bills, QRPh)
      const alphaMatch = beforeDate.match(
        /(?:ref(?:erence)?\s*(?:no\.?|id|#)?|transaction\s*id)[:\s#-]*([A-Z0-9][A-Z0-9-]{5,23})/i
      );
      if (alphaMatch && /\d{4,}/.test(alphaMatch[1])) {
        return { refNo: alphaMatch[1].trim(), bbox: line.bbox };
      }

      // 3. Check immediately following line if label and value are stacked
      const next = lines[i + 1];
      if (next) {
        const nextClean = next.text.split(MONTH_SPLIT_RE)[0].trim();
        if (
          /^\d[\d\s-]{5,22}\d$/.test(nextClean) ||
          (/^[A-Z0-9-]{6,24}$/i.test(nextClean) && /\d{4,}/.test(nextClean))
        ) {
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
  // Month-first: "Dec 11, 2026 10:36 AM" or tight OCR "Dec 11,2026 1:26 PM"
  const monthFirstRe = new RegExp(
    `\\b(${EXACT_MONTH_TOKEN})\\.?\\s+(\\d{1,2})(?:\\s*,\\s*|\\s+)((?:19|20)\\d{2})\\b(?:[\\s,]+(\\d{1,2}:\\d{2}(?:\\s*[AP]M)?))?`,
    "i"
  );
  // Day-first: "11 Dec 2026 10:36 AM" (used by BPI / Maya / some Android locales)
  const dayFirstRe = new RegExp(
    `\\b(\\d{1,2})\\s+(${EXACT_MONTH_TOKEN})\\.?(?:\\s*,\\s*|\\s+)((?:19|20)\\d{2})\\b(?:[\\s,]+(\\d{1,2}:\\d{2}(?:\\s*[AP]M)?))?`,
    "i"
  );
  // ISO numeric date: "2026-12-11 10:36" (used by BDO / BPI / SeaBank / GoTyme)
  const isoDateRe =
    /\b((?:19|20)\d{2})-(0?[1-9]|1[0-2]|1[3-9]|[2-9]\d)-(\d{1,2})\b(?:[\sT]+(\d{1,2}:\d{2}(?::\d{2})?(?:\s*[AP]M)?))?/;

  for (const line of lines) {
    // Never parse masked phone number rows (+63 9•••••2447) as receipt timestamps
    if (/\+63\b|\b09\d{2}[\s.-]*\d{3}/.test(line.text)) continue;

    const m1 = line.text.match(monthFirstRe);
    if (m1) {
      const dateText = m1[0].trim();
      const day = Number.parseInt(m1[2], 10);
      const year = Number.parseInt(m1[3], 10);
      const parsed = new Date(`${m1[1]} ${day}, ${year}`);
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

    const m2 = line.text.match(dayFirstRe);
    if (m2) {
      const dateText = m2[0].trim();
      const day = Number.parseInt(m2[1], 10);
      const year = Number.parseInt(m2[3], 10);
      const parsed = new Date(`${m2[2]} ${day}, ${year}`);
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

    const m3 = line.text.match(isoDateRe);
    if (m3) {
      const dateText = m3[0].trim();
      const year = Number.parseInt(m3[1], 10);
      const month = Number.parseInt(m3[2], 10);
      const day = Number.parseInt(m3[3], 10);
      const parsed = new Date(year, month - 1, day);
      const isInvalidCalendar =
        month < 1 ||
        month > 12 ||
        day < 1 ||
        day > 31 ||
        Number.isNaN(parsed.getTime()) ||
        parsed.getFullYear() !== year ||
        parsed.getMonth() !== month - 1 ||
        parsed.getDate() !== day;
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

// Lines belonging to remaining wallet balance, rewards, or GCash GForest eco-banners
// must never be confused with transfer Amount / Fee / Total.
const NON_TX_AMOUNT_LINE_RE =
  /\b(?:balance|available\s+bal|remaining|gforest|carbon|co2|energy|trees?|grams?|points|cashback|rewards|gscore|limit)\b/i;

/**
 * Deterministic PH e-wallet receipt validator (GCash / Maya / GoTyme / SeaBank / PH Banks).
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

    if (NON_TX_AMOUNT_LINE_RE.test(lower)) continue;

    if (/\btotal\b/i.test(lower)) {
      const val = parsePesoNumber(line.text, true);
      if (val !== null) {
        total = val;
        totalBbox = line.bbox;
      } else if (ocr.lines[i + 1] && !NON_TX_AMOUNT_LINE_RE.test(ocr.lines[i + 1].text)) {
        const nextVal = parsePesoNumber(ocr.lines[i + 1].text, true);
        if (nextVal !== null) {
          total = nextVal;
          totalBbox = ocr.lines[i + 1].bbox;
        }
      }
      continue;
    }

    if (/\bfee\b|\bcharge\b/i.test(lower)) {
      if (/\bfree\b|\bno\s+fee\b/i.test(lower)) {
        fee = 0;
      } else {
        const val = parsePesoNumber(line.text, true);
        if (val !== null) {
          fee = val;
        } else if (
          ocr.lines[i + 1] &&
          !NON_TX_AMOUNT_LINE_RE.test(ocr.lines[i + 1].text) &&
          !/\btotal\b|\bamount\b|\bref/i.test(ocr.lines[i + 1].text)
        ) {
          const nextLower = ocr.lines[i + 1].text.toLowerCase();
          if (/\bfree\b|\bno\s+fee\b/i.test(nextLower)) {
            fee = 0;
          } else {
            const nextVal = parsePesoNumber(ocr.lines[i + 1].text, true);
            if (nextVal !== null) fee = nextVal;
          }
        }
      }
      continue;
    }

    if (/\bamount\b/i.test(lower) && !/\btotal\b/i.test(lower)) {
      const val = parsePesoNumber(line.text, true);
      if (val !== null && amount === null) {
        amount = val;
        amountLineBbox = line.bbox;
      } else if (
        ocr.lines[i + 1] &&
        amount === null &&
        !NON_TX_AMOUNT_LINE_RE.test(ocr.lines[i + 1].text)
      ) {
        const nextVal = parsePesoNumber(ocr.lines[i + 1].text, true);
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
      /(?:PHP|Php|₱)\s*[\d,.]+/i.test(line.text) &&
      !/\btotal\b|\bfee\b|\bref/i.test(lower)
    ) {
      const val = parsePesoNumber(line.text, true);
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
      if (NON_TX_AMOUNT_LINE_RE.test(line.text)) continue;
      if (line.bbox.y0 < imageHeight * 0.52) {
        const val = parsePesoNumber(line.text);
        if (val !== null && val > 0 && !/\btotal\b|\bfee\b|\bref/i.test(line.text)) {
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

  // 2. Reference Number Format & Placeholder Check
  const { refNo, bbox: refBbox } = parseRefNumber(ocr.lines);
  if (refNo) {
    const compact = refNo.replace(/[\s-]/g, "");
    const digitsOnly = compact.replace(/\D/g, "");
    const isPlaceholder =
      digitsOnly.length >= 8 &&
      (/^(\d)\1{7,}$/.test(digitsOnly) ||
        /^(\d{2})\1{3,}$/.test(digitsOnly) ||
        "01234567890123456789".includes(digitsOnly.slice(0, 8)) ||
        "98765432109876543210".includes(digitsOnly.slice(0, 8)));

    if (isPlaceholder) {
      findings.push({
        id: "receipt-ref-placeholder",
        code: "INVALID_REF_FORMAT",
        severity: "medium",
        detail: `Placeholder Ref No. detected ("${refNo}")`,
        box: refBbox ? normalizeBox(refBbox, imageWidth, imageHeight) : undefined,
      });
    } else if (flavor === "gcash") {
      const isSpecialGcashTx =
        /\b(?:bank\s+transfer|send\s+to\s+bank|instapay|pesonet|pay\s+bills|biller|buy\s+load|qr\s*ph|pay\s+qr|merchant|remittance)\b/i.test(
          ocr.text
        );
      // Express Send uses 10–13 digits; Bank Transfer / Pay Bills / QRPh may carry bank/biller prefixes
      const isValidGcashRef = isSpecialGcashTx
        ? /^[A-Z0-9]{6,24}$/i.test(compact) && /\d{4,}/.test(compact)
        : /^\d{10,13}$/.test(compact);

      if (!isValidGcashRef) {
        findings.push({
          id: "receipt-ref-invalid",
          code: "INVALID_REF_FORMAT",
          severity: "medium",
          detail: `Expected ${isSpecialGcashTx ? "6-24 char reference ID" : "10-13 digits"}, got "${refNo}" (${compact.length} chars)`,
          box: refBbox ? normalizeBox(refBbox, imageWidth, imageHeight) : undefined,
        });
      }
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

  // 4. Full-Screen Mobile Chrome vs Non-Phone Aspect Ratio Contradiction:
  // When BOTH the top full-screen header AND bottom full-screen action bar are present
  // (confirming an uncropped screen capture, NOT a cropped receipt), real smartphones
  // never render full-bleed A4/desktop aspect ratios (w/h >= 0.64; phones are 0.42-0.58).
  const hasFullScreenMobileChrome =
    /\b(?:express\s+send|send\s+money|transfer\s+(?:successful|complete)|payment\s+successful|transaction\s+successful)\b/i.test(
      ocr.text
    ) &&
    /\b(?:download|save\s+(?:receipt|image))\b/i.test(ocr.text) &&
    /\bshare(?:\s+receipt)?\b/i.test(ocr.text);
  if (
    hasFullScreenMobileChrome &&
    imageWidth > 0 &&
    imageHeight > 0 &&
    imageWidth / imageHeight >= 0.64
  ) {
    findings.push({
      id: "receipt-non-mobile-aspect",
      code: "NON_MOBILE_CHROME_ASPECT",
      severity: "medium",
      detail: `Full-screen mobile UI at non-phone aspect (${imageWidth}×${imageHeight})`,
    });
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
