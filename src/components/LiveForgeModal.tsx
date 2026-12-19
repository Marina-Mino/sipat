"use client";

import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { X } from "lucide-react";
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
      Math.min(9_999_999, Number.parseFloat(forgedInput.replace(/,/g, "")) || 42500)
    );
    const originalAmount = Math.max(
      1,
      Math.min(9_999_999, Number.parseFloat(originalInput.replace(/,/g, "")) || 1500)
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
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/72 backdrop-blur-[2px] p-4"
          onClick={onClose}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.97, y: 6 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 6 }}
            transition={{ type: "spring", stiffness: 460, damping: 36 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[420px] rounded-xl bg-[var(--bg-chrome)] border border-white/12 shadow-[0_24px_64px_rgba(0,0,0,0.8)] overflow-hidden"
          >
            <div className="flex items-start justify-between px-5 pt-5 pb-4 border-b border-[var(--border-hairline)]">
              <div>
                <h2 className="text-[15px] font-semibold text-[var(--text-primary)]">
                  {t.title}
                </h2>
                <p className="mt-1 text-[12.5px] leading-relaxed text-[var(--text-secondary)]">
                  {t.subtitle}
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close Live Forge"
                className="p-1 rounded-md text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-white/[0.06] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-5 space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <span className="block text-[12px] text-[var(--text-secondary)] mb-1.5">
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
                    className="w-full px-3 py-2 rounded-md bg-[#0A0D12] border border-[var(--border-hairline)] focus:border-white/30 focus:outline-none font-mono tabular-nums text-[14px] text-[var(--text-primary)]"
                    required
                  />
                </label>

                <label className="block">
                  <span className="block text-[12px] text-[var(--text-secondary)] mb-1.5">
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
                    className="w-full px-3 py-2 rounded-md bg-[#0A0D12] border border-[var(--border-hairline)] focus:border-white/30 focus:outline-none font-mono tabular-nums text-[14px] text-[var(--text-primary)]"
                    required
                  />
                </label>
              </div>

              <div>
                <span className="block text-[12px] text-[var(--text-secondary)] mb-1.5">
                  {t.style}
                </span>
                <div className="grid grid-cols-1 gap-1.5">
                  {(
                    [
                      ["jpeg-splice", t.styleJpeg],
                      ["png-coverup", t.stylePng],
                    ] as const
                  ).map(([value, label]) => {
                    const active = style === value;
                    return (
                      <button
                        key={value}
                        type="button"
                        onClick={() => setStyle(value)}
                        className={`text-left px-3 py-2 rounded-md border text-[12.5px] transition-colors cursor-pointer ${
                          active
                            ? "bg-[#1A202B] border-white/22 text-[var(--text-primary)]"
                            : "bg-[#0A0D12] border-[var(--border-hairline)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                        }`}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-[var(--border-hairline)]">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-3 py-1.5 text-[12.5px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                >
                  {t.cancel}
                </button>
                <button
                  id="forge-submit-btn"
                  type="submit"
                  disabled={isBusy}
                  className="px-3.5 py-1.5 rounded-md text-[12.5px] font-medium bg-[#E8ECF2] text-[#090B0E] hover:bg-white disabled:opacity-50 transition-colors cursor-pointer"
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
