"use client";

import { useState } from "react";
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronRight,
  Loader2,
} from "lucide-react";
import type {
  HotspotPin,
  LensId,
  SyntheticUiReport,
} from "@/lib/forensics/types";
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
  syntheticUi: SyntheticUiReport | null;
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

function FeatureHeading({
  title,
  accent,
}: {
  title: string;
  accent: "alert" | "clean" | "neutral";
}) {
  const barColor =
    accent === "alert"
      ? "var(--signal-alert)"
      : accent === "clean"
        ? "var(--signal-clean)"
        : "var(--border-strong)";

  return (
    <div className="flex items-center gap-2">
      <span
        aria-hidden="true"
        className="w-[3px] h-3.5 rounded-full shrink-0"
        style={{ backgroundColor: barColor }}
      />
      <h2 className="text-[13.5px] font-semibold tracking-[-0.01em] text-[var(--text-primary)]">
        {title}
      </h2>
    </div>
  );
}

export function EvidenceDrawer({
  open,
  locale,
  fileName,
  hotspots,
  syntheticUi,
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

  const isManipulated = verdictLevel !== "clean";
  const verdictText =
    verdictLevel === "clean"
      ? t.verdict.clean
      : verdictLevel === "strong"
        ? t.verdict.strong(signalCount)
        : t.verdict.suspicious(signalCount);

  const hasSyntheticUiAlert = Boolean(syntheticUi?.flagged);
  const hasPixelAlert = hotspots.length > 0 || hasSyntheticUiAlert;
  const aiProv = metadata?.aiProvenance ?? null;
  const isAiFlagged =
    aiProv?.origin === "ai-generated" || aiProv?.origin === "ai-edited";
  const hasMetadataAlert = Boolean(metadata?.hasSuspiciousSignal);
  const hasMathMismatch = Boolean(
    receipt?.findings.some((f) => f.code === "AMOUNT_TOTAL_MISMATCH")
  );
  const hasReceiptAlert = (receipt?.findings.length ?? 0) > 0;
  const hasBaselineAlert = (baseline?.anomalies.length ?? 0) > 0;
  const isPng = metadata?.binary.format === "PNG";

  return (
    <aside
      aria-label="Forensic report"
      className={`${
        open ? "translate-x-0" : "translate-x-full lg:translate-x-0"
      } fixed lg:static right-0 top-13 bottom-0 w-[356px] xl:w-[376px] shrink-0 bg-[var(--bg-drawer)] border-l border-[var(--border-hairline)] flex flex-col transition-all duration-200 z-30`}
    >
      {/* Semantic Frosted Glass Gradient Verdict Panel (Red = Manipulated, Green = Authentic) */}
      <div className="p-3.5 pb-2 shrink-0">
        <div
          className={`${
            isManipulated ? "verdict-glass-alert" : "verdict-glass-clean"
          } rounded-2xl px-4 py-3.5 transition-all duration-300`}
        >
          <div className="flex items-start gap-3">
            <div
              className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0 border mt-0.5"
              style={
                isManipulated
                  ? {
                      backgroundColor: "rgba(244, 63, 94, 0.16)",
                      borderColor: "rgba(244, 63, 94, 0.42)",
                      color: "var(--signal-alert)",
                    }
                  : {
                      backgroundColor: "rgba(93, 214, 44, 0.16)",
                      borderColor: "rgba(93, 214, 44, 0.42)",
                      color: "var(--signal-clean)",
                    }
              }
            >
              {isManipulated ? (
                <AlertTriangle className="w-4.5 h-4.5 stroke-[2.2]" />
              ) : (
                <Check className="w-4.5 h-4.5 stroke-[2.5]" />
              )}
            </div>

            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2">
                <h1 className="font-display text-[16px] font-bold tracking-[-0.02em] text-[var(--text-primary)] leading-tight">
                  {verdictText}
                </h1>
                {isOcrRunning && (
                  <Loader2
                    className="w-3.5 h-3.5 animate-spin shrink-0"
                    style={{ color: "var(--radar-green)" }}
                  />
                )}
              </div>

              <div className="mt-1.5 flex items-center gap-2.5 text-[12px] text-[var(--text-secondary)] tabular-nums">
                <span className="truncate font-medium" title={fileName}>
                  {fileName}
                </span>
                {metadata?.binary.format && (
                  <span className="shrink-0 opacity-85">
                    {metadata.binary.format}
                  </span>
                )}
                {metadata?.binary.width && metadata?.binary.height && (
                  <span className="shrink-0 opacity-85">
                    {metadata.binary.width}×{metadata.binary.height}
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* High-Readability Flat Editorial Report Body */}
      <div className="flex-1 overflow-y-auto sipat-scroll px-5 divide-y divide-[var(--border-hairline)]">
        {/* 1. Pixel Hotspots */}
        <section className="py-3">
          <div className="flex items-center justify-between gap-2">
            <FeatureHeading
              title={t.sections.hotspots}
              accent={hasPixelAlert ? "alert" : "clean"}
            />
            <span
              className="text-[12.5px] font-semibold tabular-nums"
              style={{
                color: hasPixelAlert
                  ? "var(--signal-alert)"
                  : "var(--signal-clean)",
              }}
            >
              {hotspots.length > 0
                ? t.hotspotsFound(hotspots.length)
                : hasSyntheticUiAlert
                  ? syntheticUi?.detectionMode === "dc-mottling"
                    ? "Synthetic surface"
                    : "Synthetic grain"
                  : locale === "fil"
                    ? "Malinis"
                    : "Clean"}
            </span>
          </div>

          {hasPixelAlert ? (
            <div className="mt-1.5 space-y-0.5 pl-[11px]">
              {hotspots.map((pin, i) => (
                <button
                  key={pin.id}
                  type="button"
                  onClick={() => onFocusCoordinate(pin.cx, pin.cy, pin.lens)}
                  className="w-full flex items-center justify-between gap-2 py-1 px-2 -mx-2 rounded-lg text-left hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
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
                    <span>{pin.label ?? `${t.lenses[pin.lens].label} anomaly`}</span>
                  </span>
                  <span className="text-[12px] font-medium tabular-nums text-[var(--text-secondary)]">
                    z = {pin.zScore.toFixed(1)}
                  </span>
                </button>
              ))}
              {hasSyntheticUiAlert && syntheticUi && (
                <button
                  type="button"
                  onClick={() => onFocusCoordinate(0.5, 0.45, "noise")}
                  className="w-full flex items-center justify-between gap-2 py-1 px-2 -mx-2 rounded-lg text-left hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
                >
                  <span className="text-[13px] font-medium text-[var(--text-primary)] leading-snug">
                    {syntheticUi.detectionMode === "dc-mottling"
                      ? t.syntheticUiMottleFlag(
                          Math.round(syntheticUi.mottledBlockRatio * 100)
                        )
                      : t.syntheticUiFlag(
                          Math.round(syntheticUi.noisyBlockRatio * 100)
                        )}
                  </span>
                  <span className="text-[11.5px] font-medium tabular-nums text-[var(--text-secondary)] shrink-0">
                    {syntheticUi.detectionMode === "dc-mottling"
                      ? `osc ${syntheticUi.meanBlockOscillation.toFixed(2)}`
                      : `grain ${syntheticUi.meanHighPass.toFixed(1)}`}
                  </span>
                </button>
              )}
            </div>
          ) : (
            <p className="mt-1.5 pl-[11px] text-[13px] text-[var(--text-secondary)]">
              {t.hotspotsEmpty}
            </p>
          )}

          {isPng && (
            <p className="mt-1.5 pl-[11px] text-[12px] text-[var(--text-muted)]">
              {t.pngElaNote}
            </p>
          )}
        </section>

        {/* 2. Binary & Metadata */}
        <section className="py-3">
          <div className="flex items-center justify-between gap-2">
            <FeatureHeading
              title={t.sections.metadata}
              accent={hasMetadataAlert ? "alert" : "clean"}
            />
            <span
              className="text-[12.5px] font-semibold"
              style={{
                color: hasMetadataAlert
                  ? "var(--signal-alert)"
                  : "var(--signal-clean)",
              }}
            >
              {isAiFlagged
                ? aiProv?.origin === "ai-edited"
                  ? locale === "fil"
                    ? "AI edit"
                    : "AI edited"
                  : locale === "fil"
                    ? "Gawang AI"
                    : "AI generated"
                : hasMetadataAlert
                  ? (metadata?.binary.editorHits[0]?.editor ??
                    (metadata?.findings.some((f) => f.code === "SYNTHETIC_EXPORT_DPI")
                      ? "Export header"
                      : "Flagged"))
                  : locale === "fil"
                    ? "Malinis"
                    : "Clean"}
            </span>
          </div>

          {metadata ? (
            <div className="mt-1.5 pl-[11px] space-y-1.5">
              {isAiFlagged && aiProv && (
                <p
                  className="text-[13px] font-semibold leading-snug"
                  style={{ color: "var(--signal-alert)" }}
                >
                  {aiProv.origin === "ai-edited"
                    ? t.metadataAiEdited(aiProv.generator, aiProv.source)
                    : t.metadataAiGenerated(aiProv.generator, aiProv.source)}
                </p>
              )}

              {metadata.binary.editorHits.map((hit, idx) => (
                <p
                  key={`${hit.editor}-${idx}`}
                  className="text-[13px] font-medium text-[var(--text-primary)] leading-snug"
                >
                  {t.metadataEditorHit(hit.editor, hit.source)}
                </p>
              ))}

              {metadata.findings
                .filter(
                  (f) =>
                    (f.severity === "high" || f.severity === "medium") &&
                    f.code !== "AI_GENERATED_PROVENANCE" &&
                    f.code !== "AI_EDITED_PROVENANCE" &&
                    f.code !== "EDITOR_SIGNATURE"
                )
                .map((finding) => (
                  <p
                    key={finding.id}
                    className="text-[13px] font-medium text-[var(--text-primary)] leading-snug"
                  >
                    {finding.detail}
                  </p>
                ))}

              {!isAiFlagged &&
                metadata.binary.editorHits.length === 0 &&
                !metadata.findings.some(
                  (f) =>
                    (f.severity === "high" || f.severity === "medium") &&
                    f.code !== "AI_GENERATED_PROVENANCE" &&
                    f.code !== "AI_EDITED_PROVENANCE" &&
                    f.code !== "EDITOR_SIGNATURE"
                ) && (
                  <p className="text-[13px] text-[var(--text-secondary)]">
                    {t.metadataClean}
                  </p>
                )}

              {metadata.findings
                .filter(
                  (f) =>
                    f.severity === "info" &&
                    !(isPng && f.code === "PNG_ELA_CAVEAT")
                )
                .map((note) => (
                  <p
                    key={note.id}
                    className="text-[11.5px] text-[var(--text-muted)] leading-snug"
                  >
                    {note.detail}
                  </p>
                ))}

              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-3 text-[12px] tabular-nums text-[var(--text-secondary)]">
                  {metadata.binary.jpegEstimatedQuality !== null && (
                    <span>Quality ~Q{metadata.binary.jpegEstimatedQuality}</span>
                  )}
                  <span>{(metadata.binary.fileSize / 1024).toFixed(1)} KB</span>
                </div>

                {metadata.binary.segments.length > 0 && (
                  <button
                    id="toggle-raw-segments-btn"
                    type="button"
                    onClick={() => setShowRawChunks((s) => !s)}
                    className="inline-flex items-center gap-0.5 text-[12px] font-medium text-[var(--text-secondary)] hover:text-[var(--radar-green)] transition-colors cursor-pointer"
                  >
                    {showRawChunks ? (
                      <ChevronDown className="w-3.5 h-3.5" />
                    ) : (
                      <ChevronRight className="w-3.5 h-3.5" />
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
                      className="flex items-baseline justify-between gap-2 text-[11px] font-mono tabular-nums"
                    >
                      <span
                        className="shrink-0 font-semibold"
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
            <p className="mt-1.5 pl-[11px] text-[13px] text-[var(--text-muted)]">
              —
            </p>
          )}
        </section>

        {/* 3. Receipt Math */}
        <section className="py-3">
          <div className="flex items-center justify-between gap-2">
            <FeatureHeading
              title={t.sections.receipt}
              accent={
                receipt?.isReceipt
                  ? hasReceiptAlert
                    ? "alert"
                    : "clean"
                  : "neutral"
              }
            />
            {isOcrRunning && !receipt ? (
              <span className="text-[12px] text-[var(--text-muted)]">…</span>
            ) : receipt?.isReceipt ? (
              <span
                className="text-[12.5px] font-semibold"
                style={{
                  color: hasReceiptAlert
                    ? "var(--signal-alert)"
                    : "var(--signal-clean)",
                }}
              >
                {hasMathMismatch
                  ? locale === "fil"
                    ? "Hindi tugma"
                    : "Mismatch"
                  : hasReceiptAlert
                    ? locale === "fil"
                      ? "May puna"
                      : "Flagged"
                    : locale === "fil"
                      ? "Tugma"
                      : "Verified"}
              </span>
            ) : (
              <span className="text-[12px] text-[var(--text-muted)]">—</span>
            )}
          </div>

          {isOcrRunning && !receipt ? (
            <p className="mt-1.5 pl-[11px] text-[13px] text-[var(--text-muted)]">
              {t.runningOcr}
            </p>
          ) : receipt && receipt.isReceipt ? (
            <div className="mt-2 pl-[11px]">
              <dl
                className="grid grid-cols-2 gap-y-1.5 rounded-lg px-3 py-2 text-[13px] tabular-nums"
                style={{ backgroundColor: "var(--ledger-bg)" }}
              >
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
                  className="text-right font-bold"
                  style={{
                    color: hasMathMismatch
                      ? "var(--signal-alert)"
                      : "var(--text-primary)",
                  }}
                >
                  {formatPeso(receipt.total)}
                </dd>

                {receipt.refNo && (
                  <>
                    <dt className="text-[var(--text-muted)] text-[12px] pt-0.5">
                      Ref No.
                    </dt>
                    <dd className="text-right text-[var(--text-secondary)] text-[12px] pt-0.5 truncate">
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
                        className="text-[12.5px] font-medium"
                        style={{ color: "var(--signal-alert)" }}
                      >
                        {finding.code === "INVALID_REF_FORMAT"
                          ? finding.id === "receipt-ref-placeholder"
                            ? finding.detail
                            : t.receiptBadRef(receipt.refNo ?? "")
                          : finding.code === "NON_MOBILE_CHROME_ASPECT"
                            ? finding.detail
                            : t.receiptBadDate(receipt.dateText ?? "")}
                      </p>
                    ))}
                </div>
              )}
            </div>
          ) : (
            <p className="mt-1.5 pl-[11px] text-[13px] text-[var(--text-secondary)]">
              {t.receiptNotDetected}
            </p>
          )}
        </section>

        {/* 4. Typography Baseline */}
        <section className="py-3">
          <div className="flex items-center justify-between gap-2">
            <FeatureHeading
              title={t.sections.baseline}
              accent={hasBaselineAlert ? "alert" : "clean"}
            />
            {isOcrRunning && !baseline ? (
              <span className="text-[12px] text-[var(--text-muted)]">…</span>
            ) : (
              <span
                className="text-[12.5px] font-semibold tabular-nums"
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
            <p className="mt-1.5 pl-[11px] text-[13px] text-[var(--text-muted)]">
              {t.runningOcr}
            </p>
          ) : baseline && baseline.anomalies.length > 0 ? (
            <div className="mt-1.5 pl-[11px] space-y-0.5">
              {baseline.anomalies.map((anom) => (
                <button
                  key={anom.id}
                  type="button"
                  onClick={() =>
                    onFocusCoordinate(anom.cx, anom.cy, isPng ? "coverup" : "ela")
                  }
                  className="block w-full text-left py-1 px-2 -mx-2 rounded-lg text-[13px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors cursor-pointer tabular-nums"
                >
                  {t.baselineDrift(anom.driftPx, anom.tokenText)}
                </button>
              ))}
            </div>
          ) : (
            <p className="mt-1.5 pl-[11px] text-[13px] text-[var(--text-secondary)]">
              {t.baselineClean}
            </p>
          )}
        </section>
      </div>

      {/* Honest Scope Footnote */}
      <div className="px-5 pr-14 py-2.5 border-t border-[var(--border-hairline)] text-[11.5px] leading-relaxed text-[var(--text-secondary)]">
        {t.verdict.honestFootnote}
      </div>
    </aside>
  );
}
