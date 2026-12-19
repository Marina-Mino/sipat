"use client";

import { useState } from "react";
import { ChevronDown, ChevronRight, Loader2 } from "lucide-react";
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

  const fileSummaryParts = [
    fileName,
    metadata?.binary.format,
    metadata?.binary.width && metadata?.binary.height
      ? `${metadata.binary.width}×${metadata.binary.height}`
      : null,
  ].filter(Boolean);

  return (
    <aside
      aria-label="Forensic report"
      className={`${
        open ? "translate-x-0" : "translate-x-full lg:translate-x-0"
      } fixed lg:static right-0 top-13 bottom-0 w-[344px] xl:w-[364px] shrink-0 bg-[var(--bg-drawer)] border-l border-[var(--border-hairline)] flex flex-col transition-all duration-200 z-30`}
    >
      {/* Clean Frosted Green-Glass Verdict Header (zero badge/counter clutter) */}
      <div className="p-3.5 pb-2.5 shrink-0">
        <div className="verdict-green-glass rounded-xl px-4 py-3.5">
          <div className="flex items-center gap-2.5">
            <span
              className="w-2 h-2 rounded-full shrink-0"
              style={{
                backgroundColor:
                  verdictLevel === "clean"
                    ? "var(--signal-clean)"
                    : verdictLevel === "strong"
                      ? "var(--signal-alert)"
                      : "var(--signal-warn)",
              }}
            />
            <h1 className="font-display text-[15.5px] font-semibold tracking-[-0.015em] text-[var(--text-primary)] leading-snug">
              {verdictText}
            </h1>
            {isOcrRunning && (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--radar-green)] ml-auto shrink-0" />
            )}
          </div>
          <p
            className="mt-1 pl-[18px] text-[12px] text-[var(--text-secondary)] truncate tabular-nums"
            title={fileSummaryParts.join(" · ")}
          >
            {fileSummaryParts.join(" · ")}
          </p>
        </div>
      </div>

      {/* Clean, Flat Editorial Report Body — Zero Nested Bento Cards */}
      <div className="flex-1 overflow-y-auto sipat-scroll px-5 divide-y divide-[var(--border-hairline)]">
        {/* 1. Pixel Hotspots */}
        <section className="py-3">
          <div className="flex items-baseline justify-between gap-2">
            <h2 className="text-[12px] font-medium text-[var(--text-muted)]">
              {t.sections.hotspots}
            </h2>
            <span
              className="text-[12px] font-semibold tabular-nums"
              style={{
                color:
                  hotspots.length > 0
                    ? "var(--signal-alert)"
                    : "var(--signal-clean)",
              }}
            >
              {hotspots.length > 0
                ? t.hotspotsFound(hotspots.length)
                : locale === "fil"
                  ? "Malinis"
                  : "Clean"}
            </span>
          </div>

          {hotspots.length > 0 ? (
            <div className="mt-1.5 space-y-0.5">
              {hotspots.map((pin, i) => (
                <button
                  key={pin.id}
                  type="button"
                  onClick={() => onFocusCoordinate(pin.cx, pin.cy, pin.lens)}
                  className="w-full flex items-center justify-between gap-2 py-1 px-1.5 -mx-1.5 rounded-md text-left hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
                >
                  <span className="inline-flex items-center gap-2 text-[13px] font-medium text-[var(--text-primary)]">
                    <span
                      className="w-4 h-4 rounded-full text-[10px] font-semibold flex items-center justify-center text-white shrink-0"
                      style={{
                        backgroundColor:
                          pin.severity === "high"
                            ? "var(--signal-alert)"
                            : "var(--radar-green)",
                      }}
                    >
                      {i + 1}
                    </span>
                    <span>{t.lenses[pin.lens].label} anomaly</span>
                  </span>
                  <span className="text-[12px] tabular-nums text-[var(--text-muted)]">
                    z = {pin.zScore.toFixed(1)}
                  </span>
                </button>
              ))}
            </div>
          ) : (
            <p className="mt-1 text-[13px] text-[var(--text-secondary)]">
              {t.hotspotsEmpty}
            </p>
          )}

          {isPng && (
            <p className="mt-1.5 text-[11.5px] text-[var(--text-muted)]">
              {t.pngElaNote}
            </p>
          )}
        </section>

        {/* 2. Metadata */}
        <section className="py-3">
          <div className="flex items-baseline justify-between gap-2">
            <h2 className="text-[12px] font-medium text-[var(--text-muted)]">
              {t.sections.metadata}
            </h2>
            <span
              className="text-[12px] font-semibold"
              style={{
                color: hasMetadataAlert
                  ? "var(--signal-alert)"
                  : "var(--signal-clean)",
              }}
            >
              {hasMetadataAlert
                ? (metadata?.binary.editorHits[0]?.editor ?? "Flagged")
                : locale === "fil"
                  ? "Malinis"
                  : "Clean"}
            </span>
          </div>

          {metadata ? (
            <div className="mt-1 space-y-1">
              {metadata.binary.editorHits.length > 0 ? (
                metadata.binary.editorHits.map((hit, idx) => (
                  <p
                    key={`${hit.editor}-${idx}`}
                    className="text-[13px] font-medium text-[var(--text-primary)] leading-snug"
                  >
                    {t.metadataEditorHit(hit.editor, hit.source)}
                  </p>
                ))
              ) : (
                <p className="text-[13px] text-[var(--text-secondary)]">
                  {t.metadataClean}
                </p>
              )}

              <div className="flex items-center justify-between gap-2 pt-0.5">
                <span className="text-[11.5px] tabular-nums text-[var(--text-muted)]">
                  {[
                    metadata.binary.jpegEstimatedQuality !== null
                      ? `~Q${metadata.binary.jpegEstimatedQuality}`
                      : null,
                    `${(metadata.binary.fileSize / 1024).toFixed(1)} KB`,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </span>

                {metadata.binary.segments.length > 0 && (
                  <button
                    id="toggle-raw-segments-btn"
                    type="button"
                    onClick={() => setShowRawChunks((s) => !s)}
                    className="inline-flex items-center gap-0.5 text-[11.5px] font-medium text-[var(--text-muted)] hover:text-[var(--radar-green)] transition-colors cursor-pointer"
                  >
                    {showRawChunks ? (
                      <ChevronDown className="w-3 h-3" />
                    ) : (
                      <ChevronRight className="w-3 h-3" />
                    )}
                    {t.metadataChunksToggle(metadata.binary.segments.length)}
                  </button>
                )}
              </div>

              {showRawChunks && (
                <div className="mt-1.5 max-h-28 overflow-y-auto sipat-scroll rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-hairline)] p-2 space-y-0.5">
                  {metadata.binary.segments.map((seg, idx) => (
                    <div
                      key={`${seg.code}-${seg.offset}-${idx}`}
                      className="flex items-baseline justify-between gap-2 text-[10.5px] font-mono tabular-nums"
                    >
                      <span
                        className="shrink-0 font-medium"
                        style={{ color: "var(--radar-green)" }}
                      >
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
          ) : (
            <p className="mt-1 text-[13px] text-[var(--text-muted)]">—</p>
          )}
        </section>

        {/* 3. Receipt Math */}
        <section className="py-3">
          <div className="flex items-baseline justify-between gap-2">
            <h2 className="text-[12px] font-medium text-[var(--text-muted)]">
              {t.sections.receipt}
            </h2>
            {isOcrRunning && !receipt ? (
              <span className="text-[11.5px] text-[var(--text-muted)]">…</span>
            ) : receipt?.isReceipt ? (
              <span
                className="text-[12px] font-semibold"
                style={{
                  color: hasReceiptAlert
                    ? "var(--signal-alert)"
                    : "var(--signal-clean)",
                }}
              >
                {hasReceiptAlert
                  ? locale === "fil"
                    ? "Hindi tugma"
                    : "Mismatch"
                  : locale === "fil"
                    ? "Tugma"
                    : "Verified"}
              </span>
            ) : (
              <span className="text-[12px] text-[var(--text-muted)]">—</span>
            )}
          </div>

          {isOcrRunning && !receipt ? (
            <p className="mt-1 text-[12.5px] text-[var(--text-muted)]">
              {t.runningOcr}
            </p>
          ) : receipt && receipt.isReceipt ? (
            <div className="mt-1.5">
              <dl className="grid grid-cols-2 gap-y-1 text-[12.5px] tabular-nums">
                <dt className="text-[var(--text-secondary)]">Amount</dt>
                <dd className="text-right font-semibold text-[var(--text-primary)]">
                  {formatPeso(receipt.amount)}
                </dd>

                <dt className="text-[var(--text-secondary)]">Fee</dt>
                <dd className="text-right text-[var(--text-secondary)]">
                  {formatPeso(receipt.fee ?? 0)}
                </dd>

                <dt className="text-[var(--text-secondary)]">Total</dt>
                <dd
                  className="text-right font-semibold"
                  style={{
                    color: hasReceiptAlert
                      ? "var(--signal-alert)"
                      : "var(--text-primary)",
                  }}
                >
                  {formatPeso(receipt.total)}
                </dd>

                {receipt.refNo && (
                  <>
                    <dt className="text-[var(--text-muted)] text-[11.5px] pt-0.5">
                      Ref No.
                    </dt>
                    <dd className="text-right text-[var(--text-muted)] text-[11.5px] pt-0.5 truncate">
                      {receipt.refNo}
                    </dd>
                  </>
                )}
              </dl>

              {receipt.findings.some((f) => f.code !== "AMOUNT_TOTAL_MISMATCH") && (
                <div className="mt-1.5 space-y-0.5">
                  {receipt.findings
                    .filter((f) => f.code !== "AMOUNT_TOTAL_MISMATCH")
                    .map((finding) => (
                      <p
                        key={finding.id}
                        className="text-[12px] font-medium"
                        style={{ color: "var(--signal-alert)" }}
                      >
                        {finding.code === "INVALID_REF_FORMAT"
                          ? t.receiptBadRef(receipt.refNo ?? "")
                          : t.receiptBadDate(receipt.dateText ?? "")}
                      </p>
                    ))}
                </div>
              )}
            </div>
          ) : (
            <p className="mt-1 text-[12.5px] text-[var(--text-muted)]">
              {t.receiptNotDetected}
            </p>
          )}
        </section>

        {/* 4. Typography Baseline */}
        <section className="py-3">
          <div className="flex items-baseline justify-between gap-2">
            <h2 className="text-[12px] font-medium text-[var(--text-muted)]">
              {t.sections.baseline}
            </h2>
            {isOcrRunning && !baseline ? (
              <span className="text-[11.5px] text-[var(--text-muted)]">…</span>
            ) : (
              <span
                className="text-[12px] font-semibold tabular-nums"
                style={{
                  color: hasBaselineAlert
                    ? "var(--signal-alert)"
                    : "var(--signal-clean)",
                }}
              >
                {hasBaselineAlert && baseline?.anomalies[0]
                  ? `${baseline.anomalies[0].driftPx > 0 ? "+" : ""}${baseline.anomalies[0].driftPx.toFixed(1)}px`
                  : locale === "fil"
                    ? "Pantay"
                    : "Aligned"}
              </span>
            )}
          </div>

          {isOcrRunning && !baseline ? (
            <p className="mt-1 text-[12.5px] text-[var(--text-muted)]">
              {t.runningOcr}
            </p>
          ) : baseline && baseline.anomalies.length > 0 ? (
            <div className="mt-1 space-y-0.5">
              {baseline.anomalies.map((anom) => (
                <button
                  key={anom.id}
                  type="button"
                  onClick={() =>
                    onFocusCoordinate(anom.cx, anom.cy, isPng ? "coverup" : "ela")
                  }
                  className="block w-full text-left py-0.5 px-1.5 -mx-1.5 rounded-md text-[13px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors cursor-pointer tabular-nums"
                >
                  {t.baselineDrift(anom.driftPx, anom.tokenText)}
                </button>
              ))}
            </div>
          ) : (
            <p className="mt-1 text-[13px] text-[var(--text-secondary)]">
              {t.baselineClean}
            </p>
          )}
        </section>
      </div>

      {/* Honest Scope Footnote with dev toolbar clearance */}
      <div className="px-5 pr-14 py-2.5 border-t border-[var(--border-hairline)] text-[11px] leading-relaxed text-[var(--text-muted)]">
        {t.verdict.honestFootnote}
      </div>
    </aside>
  );
}
