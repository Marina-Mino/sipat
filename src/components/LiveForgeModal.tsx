"use client";

import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { FlaskConical, X } from "lucide-react";
import type { ForgeReceiptOptions, ForgeStyle } from "@/lib/demo/forgeReceipt";
import { MESSAGES, type Locale } from "@/lib/i18n/messages";

interface LiveForgeModalProps {
  open: boolean;
  locale: Locale;
  isBusy: boolean;
  onClose: () => void;
  onForge: (opts: ForgeReceiptOptions) => void;
}

export function LiveForgeModal({
  open,
  locale,
  isBusy,
  onClose,
  onForge,
}: LiveForgeModalProps) {
  const [forgedInput, setForgedInput] = useState("42500");
  const [originalInput, setOriginalInput] = useState("1500");
  const [style, setStyle] = useState<ForgeStyle>("jpeg-splice");
  const t = MESSAGES[locale].forgeModal;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const forgedAmount = Math.max(
      1,
      Math.min(
        9_999_999,
        Number.parseFloat(forgedInput.replace(/,/g, "")) || 42500
      )
    );
    const originalAmount = Math.max(
      1,
      Math.min(
        9_999_999,
        Number.parseFloat(originalInput.replace(/,/g, "")) || 1500
      )
    );
    onForge({ forgedAmount, originalAmount, style });
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-sm p-4"
          onClick={onClose}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            transition={{ type: "spring", stiffness: 440, damping: 32 }}
            onClick={(e) => e.stopPropagation()}
            style={{ backgroundColor: "var(--modal-bg)" }}
            className="w-full max-w-[430px] rounded-2xl border border-[var(--border-strong)] shadow-2xl overflow-hidden"
          >
            <div className="flex items-start justify-between px-5 pt-5 pb-4 border-b border-[var(--border-hairline)]">
              <div className="flex items-start gap-2.5">
                <div
                  className="w-8 h-8 rounded-lg border flex items-center justify-center shrink-0 mt-0.5"
                  style={{
                    backgroundColor: "var(--bg-hover)",
                    borderColor: "var(--verdict-border)",
                  }}
                >
                  <FlaskConical
                    className="w-4 h-4"
                    style={{ color: "var(--radar-green)" }}
                  />
                </div>
                <div>
                  <h2 className="font-display text-[16px] font-bold text-[var(--text-primary)]">
                    {t.title}
                  </h2>
                  <p className="mt-1 text-[12.5px] leading-relaxed text-[var(--text-secondary)]">
                    {t.subtitle}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close Live Forge"
                className="p-1 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-5 space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <span className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1.5">
                    {t.forgedAmount}
                  </span>
                  <input
                    id="forge-amount-input"
                    type="number"
                    min={1}
                    max={9999999}
                    step="0.01"
                    value={forgedInput}
                    onChange={(e) => setForgedInput(e.target.value)}
                    style={{ backgroundColor: "var(--input-bg)" }}
                    className="w-full px-3 py-2 rounded-xl border border-[var(--border-hairline)] focus:border-[var(--radar-green)] focus:outline-none tabular-nums font-semibold text-[14px] text-[var(--text-primary)]"
                    required
                  />
                </label>

                <label className="block">
                  <span className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1.5">
                    {t.originalTotal}
                  </span>
                  <input
                    id="forge-original-input"
                    type="number"
                    min={1}
                    max={9999999}
                    step="0.01"
                    value={originalInput}
                    onChange={(e) => setOriginalInput(e.target.value)}
                    style={{ backgroundColor: "var(--input-bg)" }}
                    className="w-full px-3 py-2 rounded-xl border border-[var(--border-hairline)] focus:border-[var(--radar-green)] focus:outline-none tabular-nums font-semibold text-[14px] text-[var(--text-primary)]"
                    required
                  />
                </label>
              </div>

              <div>
                <span className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1.5">
                  {t.style}
                </span>
                <div className="grid grid-cols-1 gap-2">
                  {(
                    [
                      ["jpeg-splice", t.styleJpeg],
                      ["png-coverup", t.stylePng],
                      ["ai-synthetic", t.styleAi],
                    ] as const
                  ).map(([value, label]) => {
                    const active = style === value;
                    return (
                      <button
                        key={value}
                        type="button"
                        onClick={() => setStyle(value)}
                        style={
                          active
                            ? {
                                backgroundColor: "var(--bg-hover)",
                                borderColor: "var(--radar-green)",
                              }
                            : { backgroundColor: "var(--input-bg)" }
                        }
                        className={`text-left px-3.5 py-2.5 rounded-xl border text-[12.5px] font-medium transition-all cursor-pointer ${
                          active
                            ? "text-[var(--text-primary)]"
                            : "border-[var(--border-hairline)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                        }`}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-[var(--border-hairline)]">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-3.5 py-1.5 rounded-full text-[12.5px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                >
                  {t.cancel}
                </button>
                <button
                  id="forge-submit-btn"
                  type="submit"
                  disabled={isBusy}
                  style={{
                    backgroundColor: "var(--radar-green)",
                    color: "var(--radar-ink)",
                  }}
                  className="px-4 py-1.5 rounded-full text-[12.5px] font-semibold disabled:opacity-50 transition-all cursor-pointer"
                >
                  {t.submit}
                </button>
              </div>
            </form>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
