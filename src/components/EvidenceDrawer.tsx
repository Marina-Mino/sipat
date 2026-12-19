"use client";

import { useState } from "react";
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronRight,
  Loader2,
} from "lucide-react";
import type { HotspotPin, LensId } from "@/lib/forensics/types";
import type { MetadataReport } from "@/lib/metadata";
import type {
  BaselineAuditResult,
  ReceiptAuditResult,
} from "@/lib/receipt/types";
import { MESSAGES, type Locale } from "@/lib/i18n/messages";

interface EvidenceDrawerProps {
  open: boolean;
  locale: Locale;
  fileName: string;
  hotspots: HotspotPin[];
  metadata: MetadataReport | null;
  receipt: ReceiptAuditResult | null;
  baseline: BaselineAuditResult | null;
  isOcrRunning: boolean;
  verdictLevel: "clean" | "suspicious" | "strong";
  signalCount: number;
  onFocusCoordinate: (cx: number, cy: number, recommendedLens?: LensId) => void;
}

function formatPeso(v: number | null): string {
  if (v === null) return "—";
  return `PHP ${v.toLocaleString("en-PH", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

/** Bespoke micro-diagram depicting aligned vs shifted baseline glyphs */
function BaselineMicroIcon({ drifted }: { drifted: boolean }) {
  return (
    <svg
      width="26"
      height="14"
      viewBox="0 0 26 14"
      fill="none"
      aria-hidden="true"
      className="shrink-0"
    >
      <line
        x1="1"
        y1="10.5"
        x2="12"
        y2="10.5"
        stroke={drifted ? "#F43F5E" : "#10B981"}
        strokeWidth="1.4"
        strokeDasharray="2 1.5"
      />
      <line
        x1="14"
        y1={drifted ? "6.5" : "10.5"}
        x2="25"
        y2={drifted ? "6.5" : "10.5"}
        stroke="#9AA3B2"
        strokeWidth="1.4"
      />
      {drifted && (
        <line
          x1="13"
          y1="6.5"
          x2="13"
          y2="10.5"
          stroke="#F43F5E"
          strokeWidth="1.1"
        />
      )}
    </svg>
  );
}

export function EvidenceDrawer({
  open,
  locale,
  fileName,
  hotspots,
  metadata,
  receipt,
  baseline,
  isOcrRunning,
  verdictLevel,
  signalCount,
  onFocusCoordinate,
}: EvidenceDrawerProps) {
  const [showRawChunks, setShowRawChunks] = useState(false);
  const t = MESSAGES[locale];

  const verdictText =
    verdictLevel === "clean"
      ? t.verdict.clean
      : verdictLevel === "strong"
        ? t.verdict.strong(signalCount)
        : t.verdict.suspicious(signalCount);

  const verdictDot =
    verdictLevel === "strong"
      ? "bg-[#F43F5E]"
      : verdictLevel === "suspicious"
        ? "bg-[#F59E0B]"
        : "bg-[#10B981]";

  const maxHotspotZ = hotspots[0]?.zScore ?? 0;
  const hotspotBarPct = Math.min(100, Math.round((maxHotspotZ / 5) * 100));

  const hasMetadataAlert = Boolean(metadata?.hasSuspiciousSignal);
  const hasReceiptAlert = (receipt?.findings.length ?? 0) > 0;
  const hasBaselineAlert = (baseline?.anomalies.length ?? 0) > 0;
  const isPng = metadata?.binary.format === "PNG";

  return (
    <aside
      aria-label="Forensic evidence inspector"
      className={`${
        open ? "translate-x-0" : "translate-x-full lg:translate-x-0"
      } fixed lg:static right-0 top-12 bottom-0 w-[332px] xl:w-[348px] shrink-0 bg-[var(--bg-chrome)] border-l border-[var(--border-hairline)] flex flex-col transition-transform duration-200 z-30`}
    >
      {/* Top Verdict Band */}
      <div className="px-5 py-4 border-b border-[var(--border-hairline)]">
        <div className="flex items-center gap-2.5">
          <span className={`w-2 h-2 rounded-full shrink-0 ${verdictDot}`} />
          <h1 className="text-[14.5px] font-semibold tracking-[-0.01em] text-[var(--text-primary)] leading-snug">
            {verdictText}
          </h1>
        </div>
        <div className="mt-1.5 flex items-center justify-between gap-2">
          <p
            className="text-[11.5px] font-mono text-[var(--text-muted)] truncate"
            title={fileName}
          >
            {fileName}
          </p>
          {isOcrRunning && (
            <span className="inline-flex items-center gap-1 text-[11px] text-[var(--text-muted)] shrink-0">
              <Loader2 className="w-3 h-3 animate-spin" />
              OCR
            </span>
          )}
        </div>
      </div>

      {/* 4 Flat Hairline-Separated Proof Sections (zero nested card clutter) */}
      <div className="flex-1 overflow-y-auto sipat-scroll divide-y divide-[var(--border-hairline)]">
        {/* 1. Pixel Hotspots */}
        <section className="px-5 py-4">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-[13px] font-medium text-[var(--text-primary)]">
              {t.sections.hotspots}
            </h2>
            <div className="w-14 h-1.5 rounded-full bg-white/[0.08] overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-300 ${
                  hotspots.length > 0 ? "bg-[#F43F5E]" : "bg-[#10B981]/60"
                }`}
                style={{
                  width: hotspots.length > 0 ? `${Math.max(24, hotspotBarPct)}%` : "12%",
                }}
              />
            </div>
          </div>

          <p className="mt-1.5 text-[12px] font-mono text-[var(--text-secondary)]">
            {hotspots.length > 0
              ? t.hotspotsFound(hotspots.length)
              : t.hotspotsEmpty}
          </p>

          {hotspots.length > 0 && (
            <div className="mt-2.5 space-y-1">
              {hotspots.map((pin, i) => (
                <button
                  key={pin.id}
                  type="button"
                  onClick={() => onFocusCoordinate(pin.cx, pin.cy, pin.lens)}
                  className="w-full flex items-center justify-between gap-2 px-2 py-1.5 -mx-2 rounded-md text-left hover:bg-white/[0.04] transition-colors cursor-pointer"
                >
                  <span className="inline-flex items-center gap-2 text-[12px] text-[var(--text-primary)]">
                    <span
                      className={`w-4 h-4 rounded-full text-[10px] font-mono font-semibold flex items-center justify-center ${
                        pin.severity === "high"
                          ? "bg-[#F43F5E] text-white"
                          : "bg-[#F59E0B] text-[#090B0E]"
                      }`}
                    >
                      {i + 1}
                    </span>
                    <span>{t.lenses[pin.lens].label} outlier</span>
                  </span>
                  <span className="text-[11.5px] font-mono tabular-nums text-[var(--text-muted)]">
                    z={pin.zScore.toFixed(1)}
                  </span>
                </button>
              ))}
            </div>
          )}

          {isPng && (
            <p className="mt-2.5 text-[11.5px] text-[var(--text-muted)] leading-relaxed">
              {t.pngElaNote}
            </p>
          )}
        </section>

        {/* 2. Binary & Metadata Walker */}
        <section className="px-5 py-4">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-[13px] font-medium text-[var(--text-primary)]">
              {t.sections.metadata}
            </h2>
            {hasMetadataAlert ? (
              <AlertTriangle className="w-3.5 h-3.5 text-[#F43F5E] shrink-0" />
            ) : (
              <Check className="w-3.5 h-3.5 text-[#10B981] shrink-0" />
            )}
          </div>

          {metadata ? (
            <div className="mt-1.5 space-y-1.5">
              {metadata.binary.editorHits.length > 0 ? (
                metadata.binary.editorHits.map((hit, idx) => (
                  <p
                    key={`${hit.editor}-${idx}`}
                    className="text-[12px] font-mono text-[#FDA4AF] leading-snug"
                  >
                    {t.metadataEditorHit(hit.editor, hit.source)}
                  </p>
                ))
              ) : (
                <p className="text-[12px] font-mono text-[var(--text-secondary)]">
                  {t.metadataClean}
                </p>
              )}

              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11.5px] font-mono tabular-nums text-[var(--text-muted)]">
                <span>{metadata.binary.format}</span>
                {metadata.binary.width && metadata.binary.height && (
                  <span>
                    {metadata.binary.width}×{metadata.binary.height}
                  </span>
                )}
                {metadata.binary.jpegEstimatedQuality !== null && (
                  <span>~Q{metadata.binary.jpegEstimatedQuality}</span>
                )}
                <span>{(metadata.binary.fileSize / 1024).toFixed(1)} KB</span>
              </div>

              {metadata.binary.segments.length > 0 && (
                <div className="pt-1">
                  <button
                    id="toggle-raw-segments-btn"
                    type="button"
                    onClick={() => setShowRawChunks((s) => !s)}
                    className="inline-flex items-center gap-1 text-[11.5px] text-[var(--text-muted)] hover:text-[var(--text-secondary)] cursor-pointer"
                  >
                    {showRawChunks ? (
                      <ChevronDown className="w-3.5 h-3.5" />
                    ) : (
                      <ChevronRight className="w-3.5 h-3.5" />
                    )}
                    {t.metadataChunksToggle(metadata.binary.segments.length)}
                  </button>

                  {showRawChunks && (
                    <div className="mt-2 max-h-40 overflow-y-auto sipat-scroll border-t border-[var(--border-hairline)] pt-2 space-y-1">
                      {metadata.binary.segments.map((seg, idx) => (
                        <div
                          key={`${seg.code}-${seg.offset}-${idx}`}
                          className="flex items-baseline justify-between gap-2 text-[11px] font-mono tabular-nums"
                        >
                          <span className="text-[var(--text-secondary)] shrink-0">
                            {seg.code}
                          </span>
                          <span
                            className="text-[var(--text-muted)] truncate flex-1"
                            title={seg.preview ?? seg.label}
                          >
                            {seg.preview ?? seg.label}
                          </span>
                          <span className="text-[var(--text-muted)]/70 shrink-0">
                            @{seg.offset}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          ) : (
            <p className="mt-1.5 text-[12px] font-mono text-[var(--text-muted)]">
              —
            </p>
          )}
        </section>

        {/* 3. Receipt Math Audit */}
        <section className="px-5 py-4">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-[13px] font-medium text-[var(--text-primary)]">
              {t.sections.receipt}
            </h2>
            {isOcrRunning ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--text-muted)]" />
            ) : hasReceiptAlert ? (
              <AlertTriangle className="w-3.5 h-3.5 text-[#F43F5E] shrink-0" />
            ) : receipt?.isReceipt ? (
              <Check className="w-3.5 h-3.5 text-[#10B981] shrink-0" />
            ) : null}
          </div>

          {isOcrRunning && !receipt ? (
            <p className="mt-1.5 text-[12px] font-mono text-[var(--text-muted)]">
              {t.runningOcr}
            </p>
          ) : receipt && receipt.isReceipt ? (
            <div className="mt-2 space-y-2">
              {receipt.findings.length > 0 ? (
                receipt.findings.map((finding) => {
                  const text =
                    finding.code === "AMOUNT_TOTAL_MISMATCH"
                      ? t.receiptMismatch(
                          formatPeso(receipt.amount),
                          formatPeso(receipt.total)
                        )
                      : finding.code === "INVALID_REF_FORMAT"
                        ? t.receiptBadRef(receipt.refNo ?? "")
                        : t.receiptBadDate(receipt.dateText ?? "");
                  return (
                    <button
                      key={finding.id}
                      type="button"
                      onClick={() => {
                        if (finding.box) {
                          onFocusCoordinate(
                            finding.box.x + finding.box.w / 2,
                            finding.box.y + finding.box.h / 2
                          );
                        }
                      }}
                      className="block w-full text-left text-[12px] font-mono text-[#FDA4AF] hover:text-white transition-colors cursor-pointer"
                    >
                      {text}
                    </button>
                  );
                })
              ) : (
                <p className="text-[12px] font-mono text-[var(--text-secondary)]">
                  {t.receiptClean}
                </p>
              )}

              <dl className="grid grid-cols-2 gap-y-1 text-[11.5px] font-mono tabular-nums pt-0.5">
                <dt className="text-[var(--text-muted)]">Amount</dt>
                <dd className="text-right text-[var(--text-secondary)]">
                  {formatPeso(receipt.amount)}
                </dd>
                <dt className="text-[var(--text-muted)]">Fee</dt>
                <dd className="text-right text-[var(--text-secondary)]">
                  {formatPeso(receipt.fee ?? 0)}
                </dd>
                <dt className="text-[var(--text-muted)]">Total</dt>
                <dd
                  className={`text-right ${
                    hasReceiptAlert
                      ? "text-[#FDA4AF] font-semibold"
                      : "text-[var(--text-secondary)]"
                  }`}
                >
                  {formatPeso(receipt.total)}
                </dd>
                {receipt.refNo && (
                  <>
                    <dt className="text-[var(--text-muted)]">Ref No.</dt>
                    <dd className="text-right text-[var(--text-secondary)] truncate">
                      {receipt.refNo}
                    </dd>
                  </>
                )}
              </dl>
            </div>
          ) : (
            <p className="mt-1.5 text-[12px] font-mono text-[var(--text-muted)]">
              {t.receiptNotDetected}
            </p>
          )}
        </section>

        {/* 4. Typography Baseline Alignment */}
        <section className="px-5 py-4">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-[13px] font-medium text-[var(--text-primary)]">
              {t.sections.baseline}
            </h2>
            <BaselineMicroIcon drifted={hasBaselineAlert} />
          </div>

          {isOcrRunning && !baseline ? (
            <p className="mt-1.5 text-[12px] font-mono text-[var(--text-muted)]">
              {t.runningOcr}
            </p>
          ) : baseline && baseline.anomalies.length > 0 ? (
            <div className="mt-1.5 space-y-1">
              {baseline.anomalies.map((anom) => (
                <button
                  key={anom.id}
                  type="button"
                  onClick={() =>
                    onFocusCoordinate(anom.cx, anom.cy, isPng ? "coverup" : "ela")
                  }
                  className="block w-full text-left text-[12px] font-mono text-[#FDA4AF] hover:text-white transition-colors cursor-pointer"
                >
                  {t.baselineDrift(anom.driftPx, anom.tokenText)}
                </button>
              ))}
            </div>
          ) : (
            <p className="mt-1.5 text-[12px] font-mono text-[var(--text-secondary)]">
              {t.baselineClean}
            </p>
          )}
        </section>
      </div>

      {/* Honest Scope Footnote */}
      <div className="px-5 pr-14 py-3 border-t border-[var(--border-hairline)] text-[11px] leading-relaxed text-[var(--text-muted)]">
        {t.verdict.honestFootnote}
      </div>
    </aside>
  );
}
