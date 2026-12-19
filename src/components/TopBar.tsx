"use client";

import { useRef } from "react";
import { motion } from "motion/react";
import { Download, FlaskConical, PanelRight, Upload } from "lucide-react";
import type { DemoCaseId } from "@/lib/demo/fixtures";
import { MESSAGES, type Locale } from "@/lib/i18n/messages";

interface TopBarProps {
  activeCase: DemoCaseId | "custom" | "forged";
  locale: Locale;
  isExportDisabled: boolean;
  isDrawerOpen: boolean;
  onSelectDemo: (id: DemoCaseId) => void;
  onUploadFile: (file: File) => void;
  onOpenForge: () => void;
  onToggleLocale: () => void;
  onExportProof: () => void;
  onToggleDrawer: () => void;
}

export function TopBar({
  activeCase,
  locale,
  isExportDisabled,
  isDrawerOpen,
  onSelectDemo,
  onUploadFile,
  onOpenForge,
  onToggleLocale,
  onExportProof,
  onToggleDrawer,
}: TopBarProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const t = MESSAGES[locale];

  const demos: { id: DemoCaseId; label: string }[] = [
    { id: "tampered-gcash", label: t.demoTampered },
    { id: "authentic-gcash", label: t.demoAuthentic },
    { id: "doctored-news", label: t.demoViral },
  ];

  return (
    <header className="h-12 shrink-0 bg-[var(--bg-chrome)] border-b border-[var(--border-hairline)] px-3 sm:px-5 flex items-center justify-between gap-2 select-none z-20">
      {/* Left: Brand wordmark + quiet local-only trust marker */}
      <div className="flex items-center gap-3 min-w-0">
        <span className="text-[15px] font-semibold tracking-[-0.02em] text-[var(--text-primary)]">
          Sipat
        </span>
        <span className="hidden sm:inline-flex items-center gap-1.5 text-[12px] text-[var(--text-muted)]">
          <span className="w-1.5 h-1.5 rounded-full bg-[var(--text-muted)]/70" />
          {t.localOnly}
        </span>
      </div>

      {/* Center: Segmented Demo Switcher + Upload & Live Forge */}
      <div className="flex items-center gap-2 min-w-0">
        <nav
          aria-label="Demo fixtures"
          className="flex items-center rounded-md border border-[var(--border-hairline)] bg-[#0B0E13] p-0.5"
        >
          {demos.map((item) => {
            const isActive = activeCase === item.id;
            return (
              <button
                key={item.id}
                id={`demo-tab-${item.id}`}
                type="button"
                onClick={() => onSelectDemo(item.id)}
                className={`relative px-2.5 sm:px-3 py-1 text-[12px] font-medium rounded-[5px] transition-colors cursor-pointer whitespace-nowrap ${
                  isActive
                    ? "text-[var(--text-primary)]"
                    : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                }`}
              >
                {isActive && (
                  <motion.span
                    layoutId="active-demo-tab"
                    transition={{ type: "spring", stiffness: 520, damping: 38 }}
                    className="absolute inset-0 rounded-[5px] bg-[#1C222D] border border-white/10 -z-0"
                  />
                )}
                <span className="relative z-10">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="flex items-center rounded-md border border-[var(--border-hairline)] bg-[#0B0E13] divide-x divide-[var(--border-hairline)]">
          <button
            id="upload-file-btn"
            type="button"
            onClick={() => inputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[12px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-white/[0.04] transition-colors cursor-pointer rounded-l-md"
          >
            <Upload className="w-3.5 h-3.5" />
            <span className="hidden md:inline">{t.upload}</span>
          </button>
          <button
            id="open-forge-btn"
            type="button"
            onClick={onOpenForge}
            title="Live Forge (F)"
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[12px] font-medium transition-colors cursor-pointer rounded-r-md ${
              activeCase === "forged"
                ? "text-[var(--text-primary)] bg-[#1C222D]"
                : "text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-white/[0.04]"
            }`}
          >
            <FlaskConical className="w-3.5 h-3.5" />
            <span className="hidden md:inline">{t.forge}</span>
          </button>
        </div>

        <input
          ref={inputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) onUploadFile(file);
            e.target.value = "";
          }}
        />
      </div>

      {/* Right: EN/FIL toggle + Export proof + mobile inspector toggle */}
      <div className="flex items-center gap-2 shrink-0">
        <button
          id="locale-toggle-btn"
          type="button"
          onClick={onToggleLocale}
          className="px-2.5 py-1 text-[11.5px] font-mono rounded-md border border-[var(--border-hairline)] bg-[#0B0E13] hover:border-[var(--border-strong)] transition-colors cursor-pointer"
          aria-label="Toggle language between English and Taglish"
        >
          <span
            className={
              locale === "en"
                ? "text-[var(--text-primary)] font-semibold"
                : "text-[var(--text-muted)]"
            }
          >
            EN
          </span>
          <span className="text-[var(--text-muted)] mx-1">/</span>
          <span
            className={
              locale === "fil"
                ? "text-[var(--text-primary)] font-semibold"
                : "text-[var(--text-muted)]"
            }
          >
            FIL
          </span>
        </button>

        <button
          id="export-proof-btn"
          type="button"
          disabled={isExportDisabled}
          onClick={onExportProof}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[12px] font-medium rounded-md border border-white/14 bg-[#171C24] text-[var(--text-primary)] hover:bg-[#1F2631] hover:border-white/22 disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
        >
          <Download className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">{t.exportProof}</span>
        </button>

        <button
          id="toggle-drawer-btn"
          type="button"
          onClick={onToggleDrawer}
          aria-label="Toggle evidence drawer"
          className={`lg:hidden p-1.5 rounded-md border border-[var(--border-hairline)] transition-colors cursor-pointer ${
            isDrawerOpen
              ? "bg-[#1C222D] text-[var(--text-primary)]"
              : "bg-[#0B0E13] text-[var(--text-secondary)]"
          }`}
        >
          <PanelRight className="w-4 h-4" />
        </button>
      </div>
    </header>
  );
}
