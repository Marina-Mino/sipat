import type { NormalizedBox, Severity } from "../forensics/types";

export interface OcrBbox {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export interface OcrSymbol {
  text: string;
  confidence: number;
  bbox: OcrBbox;
}

export interface OcrWord {
  text: string;
  confidence: number;
  bbox: OcrBbox;
  symbols: OcrSymbol[];
}

export interface OcrLine {
  text: string;
  confidence: number;
  bbox: OcrBbox;
  words: OcrWord[];
}

export interface OcrResult {
  text: string;
  lines: OcrLine[];
  words: OcrWord[];
  elapsedMs: number;
}

export type ReceiptFlavor = "gcash" | "maya" | "generic";

export interface ReceiptFinding {
  id: string;
  code:
    | "AMOUNT_TOTAL_MISMATCH"
    | "INVALID_REF_FORMAT"
    | "FUTURE_OR_INVALID_DATE"
    | "NON_MOBILE_CHROME_ASPECT";
  severity: Severity;
  detail: string;
  box?: NormalizedBox;
}

export interface ReceiptAuditResult {
  isReceipt: boolean;
  flavor: ReceiptFlavor;
  amount: number | null;
  fee: number | null;
  total: number | null;
  refNo: string | null;
  dateText: string | null;
  amountLineBbox: OcrBbox | null;
  findings: ReceiptFinding[];
}

export interface BaselineAnomaly {
  id: string;
  tokenText: string;
  driftPx: number;
  severity: "high" | "medium";
  method: "ink-projection" | "ocr-symbols";
  box: NormalizedBox;
  cx: number;
  cy: number;
}

export interface BaselineAuditResult {
  checkedLines: number;
  maxDriftPx: number;
  anomalies: BaselineAnomaly[];
}
