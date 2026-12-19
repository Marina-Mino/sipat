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
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
          onClick={onClose}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            transition={{ type: "spring", stiffness: 440, damping: 32 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[430px] rounded-2xl bg-[#111511] border border-[#5DD62C]/30 shadow-[0_24px_64px_rgba(0,0,0,0.85),0_0_40px_rgba(93,214,44,0.12)] overflow-hidden"
          >
            <div className="flex items-start justify-between px-5 pt-5 pb-4 border-b border-white/[0.08]">
              <div className="flex items-start gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-[#337418]/45 border border-[#5DD62C]/45 flex items-center justify-center shrink-0 mt-0.5">
                  <FlaskConical className="w-4 h-4 text-[#5DD62C]" />
                </div>
                <div>
                  <h2 className="font-display text-[16px] font-bold text-[#F8F8F8]">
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
                className="p-1 rounded-lg text-[var(--text-muted)] hover:text-white hover:bg-white/[0.06] cursor-pointer"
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
                    className="w-full px-3 py-2 rounded-xl bg-[#0A0D0A] border border-white/[0.1] focus:border-[#5DD62C]/65 focus:outline-none tabular-nums font-semibold text-[14px] text-[#F8F8F8]"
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
                    className="w-full px-3 py-2 rounded-xl bg-[#0A0D0A] border border-white/[0.1] focus:border-[#5DD62C]/65 focus:outline-none tabular-nums font-semibold text-[14px] text-[#F8F8F8]"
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
                    ] as const
                  ).map(([value, label]) => {
                    const active = style === value;
                    return (
                      <button
                        key={value}
                        type="button"
                        onClick={() => setStyle(value)}
                        className={`text-left px-3.5 py-2.5 rounded-xl border text-[12.5px] font-medium transition-all cursor-pointer ${
                          active
                            ? "bg-[#337418]/35 border-[#5DD62C]/60 text-[#F8F8F8] shadow-[0_0_16px_rgba(93,214,44,0.16)]"
                            : "bg-[#0A0D0A] border-white/[0.08] text-[var(--text-secondary)] hover:text-white hover:border-white/[0.18]"
                        }`}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-white/[0.08]">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-3.5 py-1.5 rounded-full text-[12.5px] font-medium text-[var(--text-secondary)] hover:text-white cursor-pointer"
                >
                  {t.cancel}
                </button>
                <button
                  id="forge-submit-btn"
                  type="submit"
                  disabled={isBusy}
                  className="px-4 py-1.5 rounded-full text-[12.5px] font-semibold bg-[#5DD62C] text-[#090F07] hover:bg-[#6FE240] shadow-[0_0_20px_rgba(93,214,44,0.35)] disabled:opacity-50 transition-all cursor-pointer"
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
