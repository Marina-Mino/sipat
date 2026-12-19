"use client";

import { useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Crosshair,
  FileCode2,
  Loader2,
  ReceiptText,
  ShieldAlert,
  ShieldCheck,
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
      width="24"
      height="14"
      viewBox="0 0 24 14"
      fill="none"
      aria-hidden="true"
      className="shrink-0"
    >
      <line
        x1="1"
        y1="10.5"
        x2="11"
        y2="10.5"
        stroke={drifted ? "#FB4B67" : "#5DD62C"}
        strokeWidth="1.6"
        strokeDasharray="2 1.5"
      />
      <line
        x1="13"
        y1={drifted ? "6" : "10.5"}
        x2="23"
        y2={drifted ? "6" : "10.5"}
        stroke="#A8B2A5"
        strokeWidth="1.6"
      />
      {drifted && (
        <line
          x1="12"
          y1="6"
          x2="12"
          y2="10.5"
          stroke="#FB4B67"
          strokeWidth="1.25"
        />
      )}
    </svg>
  );
}

function StatusPill({
  status,
}: {
  status: "alert" | "clean" | "neutral" | "loading";
}) {
  if (status === "loading") {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-medium bg-white/[0.06] text-[var(--text-secondary)]">
        <Loader2 className="w-2.5 h-2.5 animate-spin text-[#5DD62C]" />
        OCR
      </span>
    );
  }
  if (status === "alert") {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-semibold bg-[#FB4B67]/16 border border-[#FB4B67]/35 text-[#FF8CA0]">
        <AlertTriangle className="w-2.5 h-2.5" />
        Flagged
      </span>
    );
  }
  if (status === "clean") {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-semibold bg-[#5DD62C]/14 border border-[#5DD62C]/35 text-[#9AF075]">
        <CheckCircle2 className="w-2.5 h-2.5" />
        Clear
      </span>
    );
  }
  return (
    <span className="px-2 py-0.5 rounded-full text-[10.5px] font-medium bg-white/[0.05] text-[var(--text-muted)]">
      N/A
    </span>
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

  const hasMetadataAlert = Boolean(metadata?.hasSuspiciousSignal);
  const hasReceiptAlert = (receipt?.findings.length ?? 0) > 0;
  const hasBaselineAlert = (baseline?.anomalies.length ?? 0) > 0;
  const isPng = metadata?.binary.format === "PNG";

  return (
    <aside
      aria-label="Forensic evidence inspector"
      className={`${
        open ? "translate-x-0" : "translate-x-full lg:translate-x-0"
      } fixed lg:static right-0 top-13 bottom-0 w-[356px] xl:w-[376px] shrink-0 bg-[#0D100D] border-l border-white/[0.08] flex flex-col transition-transform duration-200 z-30`}
    >
      {/* Highlighted Frosted Green-Glass Verdict Hero Panel */}
      <div className="p-3 pb-1.5 shrink-0">
        <div className="verdict-green-glass rounded-2xl p-3.5 relative overflow-hidden">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-black/35 border border-[#5DD62C]/40 text-[#C8F7B5]">
                {verdictLevel === "clean" ? (
                  <ShieldCheck className="w-3.5 h-3.5 text-[#5DD62C]" />
                ) : (
                  <ShieldAlert className="w-3.5 h-3.5 text-[#FB4B67]" />
                )}
                <span>
                  {verdictLevel === "clean"
                    ? t.verdict.badgeClean
                    : t.verdict.badgeAlert}
                </span>
              </div>

              <h1 className="mt-1.5 font-display text-[16.5px] font-bold tracking-[-0.02em] text-[#F8F8F8] leading-snug">
                {verdictText}
              </h1>

              <p
                className="mt-0.5 text-[11.5px] text-[#C2D4BC]/80 truncate"
                title={fileName}
              >
                {fileName}
              </p>
            </div>

            {/* Bold Signal Counter Readout */}
            <div
              className={`shrink-0 w-10 h-10 rounded-xl flex flex-col items-center justify-center border tabular-nums ${
                verdictLevel === "clean"
                  ? "bg-[#5DD62C]/20 border-[#5DD62C]/55 text-[#B4F896]"
                  : "bg-[#FB4B67]/20 border-[#FB4B67]/50 text-[#FFD0D8]"
              }`}
            >
              <span className="font-display text-[18px] font-bold leading-none">
                {signalCount}
              </span>
              <span className="text-[8.5px] font-medium opacity-80 mt-0.5">
                {isOcrRunning ? "…" : "SIG"}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Structured, High-Clarity Forensic Report Modules */}
      <div className="flex-1 overflow-y-auto sipat-scroll px-3 py-1.5 space-y-2">
        {/* 1. Pixel Hotspots */}
        <section
          className={`rounded-xl p-3 border transition-colors ${
            hotspots.length > 0
              ? "bg-[#151815] border-[#FB4B67]/25"
              : "bg-[#141714] border-white/[0.07]"
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Crosshair
                className={`w-3.5 h-3.5 ${
                  hotspots.length > 0 ? "text-[#FB4B67]" : "text-[#5DD62C]"
                }`}
              />
              <h2 className="text-[13px] font-semibold text-[#F8F8F8]">
                {t.sections.hotspots}
              </h2>
            </div>
            <StatusPill status={hotspots.length > 0 ? "alert" : "clean"} />
          </div>

          <p className="mt-1.5 text-[12.5px] text-[var(--text-secondary)] leading-snug">
            {hotspots.length > 0
              ? t.hotspotsFound(hotspots.length)
              : t.hotspotsEmpty}
          </p>

          {hotspots.length > 0 && (
            <div className="mt-2.5 space-y-1.5">
              {hotspots.map((pin, i) => (
                <button
                  key={pin.id}
                  type="button"
                  onClick={() => onFocusCoordinate(pin.cx, pin.cy, pin.lens)}
                  className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-black/30 border border-white/[0.06] hover:border-[#5DD62C]/45 hover:bg-[#5DD62C]/[0.07] transition-all text-left cursor-pointer"
                >
                  <span className="inline-flex items-center gap-2 text-[12px] font-medium text-[#F8F8F8]">
                    <span
                      className={`w-4 h-4 rounded-full text-[10px] font-semibold flex items-center justify-center ${
                        pin.severity === "high"
                          ? "bg-[#FB4B67] text-white"
                          : "bg-[#5DD62C] text-[#090F07]"
                      }`}
                    >
                      {i + 1}
                    </span>
                    <span>{t.lenses[pin.lens].label} anomaly</span>
                  </span>
                  <span className="text-[11.5px] font-semibold tabular-nums text-[#C8F5B6]">
                    z={pin.zScore.toFixed(1)}
                  </span>
                </button>
              ))}
            </div>
          )}

          {isPng && (
            <p className="mt-2 text-[11.5px] text-[var(--text-muted)] leading-relaxed">
              {t.pngElaNote}
            </p>
          )}
        </section>

        {/* 2. Binary & Metadata Walker */}
        <section
          className={`rounded-xl p-3 border transition-colors ${
            hasMetadataAlert
              ? "bg-[#151815] border-[#FB4B67]/25"
              : "bg-[#141714] border-white/[0.07]"
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <FileCode2
                className={`w-3.5 h-3.5 ${
                  hasMetadataAlert ? "text-[#FB4B67]" : "text-[#5DD62C]"
                }`}
              />
              <h2 className="text-[13px] font-semibold text-[#F8F8F8]">
                {t.sections.metadata}
              </h2>
            </div>
            <StatusPill status={hasMetadataAlert ? "alert" : "clean"} />
          </div>

          {metadata ? (
            <div className="mt-2 space-y-2">
              {metadata.binary.editorHits.length > 0 ? (
                metadata.binary.editorHits.map((hit, idx) => (
                  <p
                    key={`${hit.editor}-${idx}`}
                    className="text-[12.5px] font-semibold text-[#FF97AA] leading-snug"
                  >
                    {t.metadataEditorHit(hit.editor, hit.source)}
                  </p>
                ))
              ) : (
                <p className="text-[12.5px] text-[var(--text-secondary)]">
                  {t.metadataClean}
                </p>
              )}

              <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-medium tabular-nums text-[var(--text-secondary)]">
                <span className="px-2 py-0.5 rounded-md bg-white/[0.05]">
                  {metadata.binary.format}
                </span>
                {metadata.binary.width && metadata.binary.height && (
                  <span className="px-2 py-0.5 rounded-md bg-white/[0.05]">
                    {metadata.binary.width}×{metadata.binary.height}
                  </span>
                )}
                {metadata.binary.jpegEstimatedQuality !== null && (
                  <span className="px-2 py-0.5 rounded-md bg-white/[0.05]">
                    ~Q{metadata.binary.jpegEstimatedQuality}
                  </span>
                )}
                <span className="px-2 py-0.5 rounded-md bg-white/[0.05]">
                  {(metadata.binary.fileSize / 1024).toFixed(1)} KB
                </span>
              </div>

              {metadata.binary.segments.length > 0 && (
                <div>
                  <button
                    id="toggle-raw-segments-btn"
                    type="button"
                    onClick={() => setShowRawChunks((s) => !s)}
                    className="inline-flex items-center gap-1 text-[11.5px] font-medium text-[var(--text-muted)] hover:text-[#5DD62C] transition-colors cursor-pointer"
                  >
                    {showRawChunks ? (
                      <ChevronDown className="w-3.5 h-3.5" />
                    ) : (
                      <ChevronRight className="w-3.5 h-3.5" />
                    )}
                    {t.metadataChunksToggle(metadata.binary.segments.length)}
                  </button>

                  {showRawChunks && (
                    <div className="mt-2 max-h-32 overflow-y-auto sipat-scroll rounded-lg bg-black/35 border border-white/[0.06] p-2 space-y-1">
                      {metadata.binary.segments.map((seg, idx) => (
                        <div
                          key={`${seg.code}-${seg.offset}-${idx}`}
                          className="flex items-baseline justify-between gap-2 text-[10.5px] font-mono tabular-nums"
                        >
                          <span className="text-[#9AF075] shrink-0">
                            {seg.code}
                          </span>
                          <span
                            className="text-[var(--text-secondary)] truncate flex-1"
                            title={seg.preview ?? seg.label}
                          >
                            {seg.preview ?? seg.label}
                          </span>
                          <span className="text-[var(--text-muted)] shrink-0">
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
            <p className="mt-1.5 text-[12.5px] text-[var(--text-muted)]">—</p>
          )}
        </section>

        {/* 3. Receipt Math Audit */}
        <section
          className={`rounded-xl p-3 border transition-colors ${
            hasReceiptAlert
              ? "bg-[#151815] border-[#FB4B67]/25"
              : "bg-[#141714] border-white/[0.07]"
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ReceiptText
                className={`w-3.5 h-3.5 ${
                  hasReceiptAlert
                    ? "text-[#FB4B67]"
                    : receipt?.isReceipt
                      ? "text-[#5DD62C]"
                      : "text-[var(--text-muted)]"
                }`}
              />
              <h2 className="text-[13px] font-semibold text-[#F8F8F8]">
                {t.sections.receipt}
              </h2>
            </div>
            <StatusPill
              status={
                isOcrRunning && !receipt
                  ? "loading"
                  : hasReceiptAlert
                    ? "alert"
                    : receipt?.isReceipt
                      ? "clean"
                      : "neutral"
              }
            />
          </div>

          {isOcrRunning && !receipt ? (
            <p className="mt-1.5 text-[12.5px] text-[var(--text-muted)]">
              {t.runningOcr}
            </p>
          ) : receipt && receipt.isReceipt ? (
            <div className="mt-2 space-y-2.5">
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
                      className="block w-full text-left px-2.5 py-2 rounded-lg bg-[#FB4B67]/12 border border-[#FB4B67]/30 text-[12.5px] font-semibold text-[#FF97AA] hover:bg-[#FB4B67]/18 transition-colors cursor-pointer tabular-nums"
                    >
                      {text}
                    </button>
                  );
                })
              ) : (
                <p className="text-[12.5px] text-[var(--text-secondary)]">
                  {t.receiptClean}
                </p>
              )}

              <dl className="grid grid-cols-2 gap-y-1.5 text-[12px] tabular-nums pt-0.5">
                <dt className="text-[var(--text-muted)]">Amount</dt>
                <dd className="text-right font-semibold text-[#F8F8F8]">
                  {formatPeso(receipt.amount)}
                </dd>
                <dt className="text-[var(--text-muted)]">Fee</dt>
                <dd className="text-right text-[var(--text-secondary)]">
                  {formatPeso(receipt.fee ?? 0)}
                </dd>
                <dt className="text-[var(--text-muted)]">Total</dt>
                <dd
                  className={`text-right font-semibold ${
                    hasReceiptAlert ? "text-[#FF97AA]" : "text-[#F8F8F8]"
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
            <p className="mt-1.5 text-[12.5px] text-[var(--text-muted)]">
              {t.receiptNotDetected}
            </p>
          )}
        </section>

        {/* 4. Typography Baseline Alignment */}
        <section
          className={`rounded-xl p-3.5 border transition-colors ${
            hasBaselineAlert
              ? "bg-[#151815] border-[#FB4B67]/25"
              : "bg-[#141714] border-white/[0.07]"
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <BaselineMicroIcon drifted={hasBaselineAlert} />
              <h2 className="text-[13px] font-semibold text-[#F8F8F8]">
                {t.sections.baseline}
              </h2>
            </div>
            <StatusPill
              status={
                isOcrRunning && !baseline
                  ? "loading"
                  : hasBaselineAlert
                    ? "alert"
                    : "clean"
              }
            />
          </div>

          {isOcrRunning && !baseline ? (
            <p className="mt-1.5 text-[12.5px] text-[var(--text-muted)]">
              {t.runningOcr}
            </p>
          ) : baseline && baseline.anomalies.length > 0 ? (
            <div className="mt-2 space-y-1.5">
              {baseline.anomalies.map((anom) => (
                <button
                  key={anom.id}
                  type="button"
                  onClick={() =>
                    onFocusCoordinate(anom.cx, anom.cy, isPng ? "coverup" : "ela")
                  }
                  className="block w-full text-left px-2.5 py-1.5 rounded-lg bg-[#FB4B67]/12 border border-[#FB4B67]/30 text-[12.5px] font-semibold text-[#FF97AA] hover:bg-[#FB4B67]/18 transition-colors cursor-pointer tabular-nums"
                >
                  {t.baselineDrift(anom.driftPx, anom.tokenText)}
                </button>
              ))}
            </div>
          ) : (
            <p className="mt-1.5 text-[12.5px] text-[var(--text-secondary)]">
              {t.baselineClean}
            </p>
          )}
        </section>
      </div>

      {/* Honest Scope Footnote with clearance for dev-only Agentation button */}
      <div className="px-4 pr-14 py-2.5 border-t border-white/[0.08] text-[11px] leading-relaxed text-[var(--text-muted)]">
        {t.verdict.honestFootnote}
      </div>
    </aside>
  );
}
