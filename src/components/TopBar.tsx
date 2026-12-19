"use client";

import { useRef } from "react";
import { Download, FlaskConical, PanelRight, Upload } from "lucide-react";
import type { DemoCaseId } from "@/lib/demo/fixtures";
import { MESSAGES, type Locale } from "@/lib/i18n/messages";

interface TopBarProps {
  activeCase: DemoCaseId | "custom" | "forged";
  locale: Locale;
  isExportDisabled: boolean;
  isDrawerOpen: boolean;
  onUploadFile: (file: File) => void;
  onOpenForge: () => void;
  onToggleLocale: () => void;
  onExportProof: () => void;
  onToggleDrawer: () => void;
}

/** Custom animated phosphor-green radar emblem for Sipat */
function SipatRadarMark() {
  return (
    <div className="relative w-8 h-8 rounded-[9px] flex items-center justify-center bg-gradient-to-b from-[#233d19]/90 to-[#0e170c] border border-[#5DD62C]/45 shadow-[0_0_20px_rgba(93,214,44,0.28),inset_0_1px_0_rgba(255,255,255,0.26)] shrink-0 overflow-hidden">
      <svg
        width="22"
        height="22"
        viewBox="0 0 24 24"
        fill="none"
        aria-hidden="true"
      >
        <defs>
          <radialGradient id="sipat-sweep-grad" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#5DD62C" stopOpacity="0.85" />
            <stop offset="100%" stopColor="#5DD62C" stopOpacity="0.05" />
          </radialGradient>
        </defs>
        {/* Outer & inner radar rings */}
        <circle
          cx="12"
          cy="12"
          r="9.5"
          stroke="#5DD62C"
          strokeOpacity="0.42"
          strokeWidth="1"
        />
        <circle
          cx="12"
          cy="12"
          r="5.5"
          stroke="#5DD62C"
          strokeOpacity="0.28"
          strokeWidth="0.9"
          strokeDasharray="2 2"
        />
        {/* Crosshair ticks */}
        <line
          x1="12"
          y1="2.5"
          x2="12"
          y2="21.5"
          stroke="#5DD62C"
          strokeOpacity="0.2"
          strokeWidth="0.8"
        />
        <line
          x1="2.5"
          y1="12"
          x2="21.5"
          y2="12"
          stroke="#5DD62C"
          strokeOpacity="0.2"
          strokeWidth="0.8"
        />
        {/* Rotating radar sweep cone */}
        <g className="animate-radar-spin">
          <path
            d="M12 12 L12 2.5 A9.5 9.5 0 0 1 20.6 8.1 Z"
            fill="url(#sipat-sweep-grad)"
          />
          <line
            x1="12"
            y1="12"
            x2="12"
            y2="2.6"
            stroke="#8CF062"
            strokeWidth="1.25"
            strokeLinecap="round"
          />
        </g>
        {/* Detected blip dot */}
        <circle cx="15.8" cy="8.2" r="1.3" fill="#9BF574" />
        {/* Center reticle */}
        <circle cx="12" cy="12" r="1.7" fill="#5DD62C" />
      </svg>
    </div>
  );
}

export function TopBar({
  activeCase,
  locale,
  isExportDisabled,
  isDrawerOpen,
  onUploadFile,
  onOpenForge,
  onToggleLocale,
  onExportProof,
  onToggleDrawer,
}: TopBarProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const t = MESSAGES[locale];

  return (
    <header className="relative h-13 shrink-0 bg-[#0E100E]/95 border-b border-white/[0.08] px-4 sm:px-5 flex items-center justify-between gap-3 select-none z-30 overflow-hidden">
      {/* Subtle emerald atmospheric aura behind brand mark (Ref 3 inspired) */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -left-8 -top-10 w-64 h-28 rounded-full opacity-45 blur-2xl"
        style={{
          background:
            "radial-gradient(circle, rgba(93,214,44,0.42) 0%, rgba(51,116,24,0.14) 55%, transparent 100%)",
        }}
      />

      {/* Left: Green Radar Emblem + Sipat Display Wordmark */}
      <div className="relative z-10 flex items-center gap-2.5 min-w-0">
        <SipatRadarMark />
        <div className="flex items-baseline gap-0.5">
          <span className="font-display text-[18px] font-bold tracking-[-0.03em] text-[#F8F8F8]">
            Sipat
          </span>
          <span className="inline-block w-1.5 h-1.5 rounded-full bg-[#5DD62C] shadow-[0_0_8px_#5DD62C]" />
        </div>
      </div>

      {/* Right: Primary Product Controls (Upload, Forge, EN/FIL, Export) */}
      <div className="relative z-10 flex items-center gap-2 shrink-0">
        <button
          id="upload-file-btn"
          type="button"
          onClick={() => inputRef.current?.click()}
          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-[12.5px] font-semibold bg-[#5DD62C] text-[#090F07] hover:bg-[#6FE240] shadow-[0_0_20px_rgba(93,214,44,0.32)] transition-all cursor-pointer"
        >
          <Upload className="w-3.5 h-3.5 stroke-[2.3]" />
          <span>{t.upload}</span>
        </button>

        <button
          id="open-forge-btn"
          type="button"
          onClick={onOpenForge}
          title="Live Forge (F)"
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[12.5px] font-medium border transition-all cursor-pointer ${
            activeCase === "forged"
              ? "bg-[#337418]/50 border-[#5DD62C]/55 text-[#F8F8F8] shadow-[0_0_16px_rgba(93,214,44,0.2)]"
              : "bg-white/[0.04] border-white/[0.11] text-[var(--text-secondary)] hover:text-white hover:border-[#5DD62C]/35 hover:bg-[#5DD62C]/[0.07]"
          }`}
        >
          <FlaskConical className="w-3.5 h-3.5 text-[#5DD62C]" />
          <span className="hidden sm:inline">{t.forge}</span>
        </button>

        <span className="hidden sm:block h-4 w-px bg-white/[0.1] mx-0.5" />

        <button
          id="locale-toggle-btn"
          type="button"
          onClick={onToggleLocale}
          className="px-2.5 py-1.5 text-[11.5px] font-semibold rounded-full border border-white/[0.1] bg-white/[0.03] hover:border-[#5DD62C]/35 transition-colors cursor-pointer"
          aria-label="Toggle language between English and Taglish"
        >
          <span
            className={
              locale === "en" ? "text-[#5DD62C]" : "text-[var(--text-muted)]"
            }
          >
            EN
          </span>
          <span className="text-[var(--text-muted)] mx-1">/</span>
          <span
            className={
              locale === "fil" ? "text-[#5DD62C]" : "text-[var(--text-muted)]"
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
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[12.5px] font-medium rounded-full border border-white/[0.12] bg-[#181B18] text-[#F8F8F8] hover:border-[#5DD62C]/40 hover:bg-[#1E251D] disabled:opacity-40 disabled:cursor-not-allowed transition-all cursor-pointer"
        >
          <Download className="w-3.5 h-3.5 text-[#A8B2A5]" />
          <span className="hidden md:inline">{t.exportProof}</span>
        </button>

        <button
          id="toggle-drawer-btn"
          type="button"
          onClick={onToggleDrawer}
          aria-label="Toggle evidence drawer"
          className={`lg:hidden p-1.5 rounded-full border border-white/[0.1] transition-colors cursor-pointer ${
            isDrawerOpen
              ? "bg-[#337418]/50 text-[#5DD62C] border-[#5DD62C]/45"
              : "bg-white/[0.04] text-[var(--text-secondary)]"
          }`}
        >
          <PanelRight className="w-4 h-4" />
        </button>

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
    </header>
  );
}
