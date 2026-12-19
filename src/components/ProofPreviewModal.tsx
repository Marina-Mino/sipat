"use client";

import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Check, Copy, Download, Moon, Sun, X } from "lucide-react";
import {
  renderProofCardCanvas,
  type ProofCardInput,
} from "@/lib/export/proofCard";

interface ProofPreviewModalProps {
  open: boolean;
  input: Omit<ProofCardInput, "theme"> | null;
  defaultTheme: "dark" | "light";
  onClose: () => void;
}

export function ProofPreviewModal({
  open,
  input,
  defaultTheme,
  onClose,
}: ProofPreviewModalProps) {
  const [cardTheme, setCardTheme] = useState<"dark" | "light">(defaultTheme);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  // Sync default card theme whenever the modal opens
  const [lastOpen, setLastOpen] = useState(false);
  if (open && !lastOpen) {
    setLastOpen(true);
    setCardTheme(defaultTheme);
    setCopied(false);
  } else if (!open && lastOpen) {
    setLastOpen(false);
  }

  useEffect(() => {
    if (!open || !input) return;
    let revoked = false;
    const canvas = renderProofCardCanvas({ ...input, theme: cardTheme });
    let createdUrl: string | null = null;

    canvas.toBlob((blob) => {
      if (!blob || revoked) return;
      createdUrl = URL.createObjectURL(blob);
      setPreviewUrl(createdUrl);
    }, "image/png");

    return () => {
      revoked = true;
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [open, input, cardTheme]);

  const handleDownload = () => {
    if (!input) return;
    const canvas = renderProofCardCanvas({ ...input, theme: cardTheme });
    canvas.toBlob((blob) => {
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      const slug = input.fileName
        .replace(/\.[^.]+$/, "")
        .replace(/[^a-z0-9-_]+/gi, "-");
      a.href = url;
      a.download = `sipat-proof-${slug || "report"}.png`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }, "image/png");
  };

  const handleCopy = async () => {
    if (!input || typeof ClipboardItem === "undefined") return;
    const canvas = renderProofCardCanvas({ ...input, theme: cardTheme });
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), "image/png")
    );
    if (!blob) return;
    try {
      await navigator.clipboard.write([
        new ClipboardItem({ "image/png": blob }),
      ]);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard write may be blocked in non-secure contexts
    }
  };

  return (
    <AnimatePresence>
      {open && input && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/68 backdrop-blur-sm p-4"
          onClick={onClose}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            transition={{ type: "spring", stiffness: 440, damping: 32 }}
            onClick={(e) => e.stopPropagation()}
            style={{ backgroundColor: "var(--modal-bg)" }}
            className="w-full max-w-[920px] rounded-2xl border border-[var(--border-strong)] shadow-2xl overflow-hidden flex flex-col max-h-[92vh]"
          >
            {/* Header */}
            <div className="flex items-center justify-between gap-3 px-5 py-3.5 border-b border-[var(--border-hairline)]">
              <div className="flex items-center gap-3 min-w-0">
                <h2 className="font-display text-[15.5px] font-bold text-[var(--text-primary)]">
                  {input.locale === "fil"
                    ? "Preview ng Proof Card"
                    : "Proof Card Preview"}
                </h2>
                <span className="text-[12px] text-[var(--text-muted)] tabular-nums hidden sm:inline">
                  1600×960 PNG
                </span>
              </div>

              <div className="flex items-center gap-2">
                {/* Export card theme switch */}
                <div
                  className="flex items-center p-0.5 rounded-full border border-[var(--border-hairline)]"
                  style={{ backgroundColor: "var(--bg-subtle)" }}
                >
                  <button
                    id="proof-theme-dark-btn"
                    type="button"
                    onClick={() => setCardTheme("dark")}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11.5px] font-medium transition-colors cursor-pointer ${
                      cardTheme === "dark"
                        ? "bg-[#192418] text-[#F8F8F8] border border-[#5DD62C]/45"
                        : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                    }`}
                  >
                    <Moon className="w-3 h-3" />
                    Dark
                  </button>
                  <button
                    id="proof-theme-light-btn"
                    type="button"
                    onClick={() => setCardTheme("light")}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11.5px] font-medium transition-colors cursor-pointer ${
                      cardTheme === "light"
                        ? "bg-white text-[#111711] border border-[#268212]/40 shadow-xs"
                        : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                    }`}
                  >
                    <Sun className="w-3 h-3" />
                    Light
                  </button>
                </div>

                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close proof preview"
                  className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Live Rendered Proof Card Image */}
            <div className="p-4 overflow-auto flex items-center justify-center bg-[var(--bg-stage)]">
              {previewUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  id="proof-card-preview-img"
                  src={previewUrl}
                  alt="Rendered Sipat forensic proof card"
                  className="w-full max-h-[64vh] object-contain rounded-xl border border-[var(--border-hairline)] shadow-xl"
                />
              ) : (
                <div className="w-full aspect-[1600/960] max-h-[60vh] rounded-xl bg-[var(--bg-subtle)] animate-pulse" />
              )}
            </div>

            {/* Action Footer */}
            <div className="flex items-center justify-between gap-3 px-5 py-3.5 border-t border-[var(--border-hairline)]">
              <p className="text-[12px] text-[var(--text-muted)] hidden sm:block">
                {input.locale === "fil"
                  ? "Ready i-paste o i-send sa Messenger o dispute report."
                  : "Ready to paste directly into Messenger or attach to a dispute."}
              </p>

              <div className="flex items-center gap-2 ml-auto">
                <button
                  id="proof-copy-btn"
                  type="button"
                  onClick={() => void handleCopy()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-[12.5px] font-medium border border-[var(--border-strong)] bg-[var(--bg-subtle)] text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
                >
                  {copied ? (
                    <>
                      <Check
                        className="w-3.5 h-3.5"
                        style={{ color: "var(--radar-green)" }}
                      />
                      <span>{input.locale === "fil" ? "Nakopya" : "Copied"}</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>
                        {input.locale === "fil" ? "Kopyahin" : "Copy PNG"}
                      </span>
                    </>
                  )}
                </button>

                <button
                  id="proof-download-btn"
                  type="button"
                  onClick={handleDownload}
                  style={{
                    backgroundColor: "var(--radar-green)",
                    color: "var(--radar-ink)",
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full text-[12.5px] font-semibold transition-all cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5 stroke-[2.3]" />
                  <span>
                    {input.locale === "fil" ? "I-download PNG" : "Download PNG"}
                  </span>
                </button>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
