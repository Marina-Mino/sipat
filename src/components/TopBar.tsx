"use client";

import { useRef } from "react";
import {
  Download,
  FlaskConical,
  Moon,
  PanelRight,
  Sun,
  Upload,
} from "lucide-react";
import type { DemoCaseId } from "@/lib/demo/fixtures";
import { MESSAGES, type Locale } from "@/lib/i18n/messages";

export type ThemeMode = "dark" | "light";

interface TopBarProps {
  activeCase: DemoCaseId | "custom" | "forged";
  locale: Locale;
  theme: ThemeMode;
  isExportDisabled: boolean;
  isDrawerOpen: boolean;
  onUploadFile: (file: File) => void;
  onOpenForge: () => void;
  onToggleLocale: () => void;
  onToggleTheme: () => void;
  onExportProof: () => void;
  onToggleDrawer: () => void;
}

/** Custom animated phosphor-green radar emblem for Sipat */
function SipatRadarMark({ theme }: { theme: ThemeMode }) {
  const isLight = theme === "light";
  return (
    <div
      className={`relative w-8 h-8 rounded-[9px] flex items-center justify-center shrink-0 overflow-hidden border transition-colors ${
        isLight
          ? "bg-gradient-to-b from-[#eaf8e4] to-[#d4f0c9] border-[#2d8a16]/35 shadow-[0_2px_10px_rgba(45,138,22,0.16),inset_0_1px_0_rgba(255,255,255,0.9)]"
          : "bg-gradient-to-b from-[#233d19]/90 to-[#0e170c] border-[#5DD62C]/45 shadow-[0_0_20px_rgba(93,214,44,0.28),inset_0_1px_0_rgba(255,255,255,0.26)]"
      }`}
    >
      <svg
        width="22"
        height="22"
        viewBox="0 0 24 24"
        fill="none"
        aria-hidden="true"
      >
        <defs>
          <radialGradient id="sipat-sweep-grad" cx="50%" cy="50%" r="50%">
            <stop
              offset="0%"
              stopColor={isLight ? "#2d8a16" : "#5DD62C"}
              stopOpacity="0.82"
            />
            <stop
              offset="100%"
              stopColor={isLight ? "#2d8a16" : "#5DD62C"}
              stopOpacity="0.06"
            />
          </radialGradient>
        </defs>
        <circle
          cx="12"
          cy="12"
          r="9.5"
          stroke={isLight ? "#2d8a16" : "#5DD62C"}
          strokeOpacity="0.45"
          strokeWidth="1"
        />
        <circle
          cx="12"
          cy="12"
          r="5.5"
          stroke={isLight ? "#2d8a16" : "#5DD62C"}
          strokeOpacity="0.3"
          strokeWidth="0.9"
          strokeDasharray="2 2"
        />
        <line
          x1="12"
          y1="2.5"
          x2="12"
          y2="21.5"
          stroke={isLight ? "#2d8a16" : "#5DD62C"}
          strokeOpacity="0.22"
          strokeWidth="0.8"
        />
        <line
          x1="2.5"
          y1="12"
          x2="21.5"
          y2="12"
          stroke={isLight ? "#2d8a16" : "#5DD62C"}
          strokeOpacity="0.22"
          strokeWidth="0.8"
        />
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
            stroke={isLight ? "#1f7d12" : "#8CF062"}
            strokeWidth="1.25"
            strokeLinecap="round"
          />
        </g>
        <circle cx="15.8" cy="8.2" r="1.3" fill={isLight ? "#2d8a16" : "#9BF574"} />
        <circle cx="12" cy="12" r="1.7" fill={isLight ? "#2d8a16" : "#5DD62C"} />
      </svg>
    </div>
  );
}

export function TopBar({
  activeCase,
  locale,
  theme,
  isExportDisabled,
  isDrawerOpen,
  onUploadFile,
  onOpenForge,
  onToggleLocale,
  onToggleTheme,
  onExportProof,
  onToggleDrawer,
}: TopBarProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const t = MESSAGES[locale];

  return (
    <header className="relative h-13 shrink-0 bg-[var(--bg-chrome)] border-b border-[var(--border-hairline)] px-4 sm:px-5 flex items-center justify-between gap-3 select-none z-30 overflow-hidden transition-colors">
      {/* Subtle emerald atmospheric aura behind brand mark */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -left-8 -top-10 w-64 h-28 rounded-full opacity-40 blur-2xl"
        style={{
          background:
            "radial-gradient(circle, rgba(93,214,44,0.36) 0%, rgba(51,116,24,0.12) 55%, transparent 100%)",
        }}
      />

      {/* Left: Green Radar Emblem + Sipat Display Wordmark */}
      <div className="relative z-10 flex items-center gap-2.5 min-w-0">
        <SipatRadarMark theme={theme} />
        <div className="flex items-baseline gap-0.5">
          <span className="font-display text-[18px] font-bold tracking-[-0.03em] text-[var(--text-primary)]">
            Sipat
          </span>
          <span
            className="inline-block w-1.5 h-1.5 rounded-full"
            style={{
              backgroundColor: "var(--radar-green)",
              boxShadow:
                theme === "dark" ? "0 0 8px #5DD62C" : "0 0 6px rgba(45,138,22,0.45)",
            }}
          />
        </div>
      </div>

      {/* Right: Primary Product Controls */}
      <div className="relative z-10 flex items-center gap-2 shrink-0">
        <button
          id="upload-file-btn"
          type="button"
          onClick={() => inputRef.current?.click()}
          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-[12.5px] font-semibold transition-all cursor-pointer"
          style={{
            backgroundColor: "var(--radar-green)",
            color: "var(--radar-ink)",
            boxShadow:
              theme === "dark"
                ? "0 0 20px rgba(93,214,44,0.3)"
                : "0 2px 10px rgba(45,138,22,0.22)",
          }}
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
              ? "bg-[var(--bg-hover)] border-[var(--radar-green)] text-[var(--text-primary)]"
              : "bg-[var(--bg-subtle)] border-[var(--border-hairline)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--border-strong)]"
          }`}
        >
          <FlaskConical
            className="w-3.5 h-3.5"
            style={{ color: "var(--radar-green)" }}
          />
          <span className="hidden sm:inline">{t.forge}</span>
        </button>

        <span className="hidden sm:block h-4 w-px bg-[var(--border-hairline)] mx-0.5" />

        {/* Theme Switch (Light / Dark) */}
        <button
          id="theme-toggle-btn"
          type="button"
          onClick={onToggleTheme}
          title={theme === "dark" ? "Switch to Light mode" : "Switch to Dark mode"}
          aria-label={
            theme === "dark" ? "Switch to Light mode" : "Switch to Dark mode"
          }
          className="p-1.5 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--border-strong)] transition-colors cursor-pointer"
        >
          {theme === "dark" ? (
            <Sun className="w-3.5 h-3.5" />
          ) : (
            <Moon className="w-3.5 h-3.5" />
          )}
        </button>

        <button
          id="locale-toggle-btn"
          type="button"
          onClick={onToggleLocale}
          className="px-2.5 py-1.5 text-[11.5px] font-semibold rounded-full border border-[var(--border-hairline)] bg-[var(--bg-subtle)] hover:border-[var(--border-strong)] transition-colors cursor-pointer"
          aria-label="Toggle language between English and Taglish"
        >
          <span
            style={{
              color:
                locale === "en" ? "var(--radar-green)" : "var(--text-muted)",
            }}
          >
            EN
          </span>
          <span className="text-[var(--text-muted)] mx-1">/</span>
          <span
            style={{
              color:
                locale === "fil" ? "var(--radar-green)" : "var(--text-muted)",
            }}
          >
            FIL
          </span>
        </button>

        <button
          id="export-proof-btn"
          type="button"
          disabled={isExportDisabled}
          onClick={onExportProof}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[12.5px] font-medium rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:border-[var(--border-strong)] disabled:opacity-40 disabled:cursor-not-allowed transition-all cursor-pointer"
        >
          <Download className="w-3.5 h-3.5 text-[var(--text-secondary)]" />
          <span className="hidden md:inline">{t.exportProof}</span>
        </button>

        <button
          id="toggle-drawer-btn"
          type="button"
          onClick={onToggleDrawer}
          aria-label="Toggle evidence drawer"
          aria-pressed={isDrawerOpen}
          style={
            isDrawerOpen
              ? {
                  borderColor: "var(--radar-green)",
                  backgroundColor: "var(--bg-hover)",
                  color: "var(--radar-green)",
                }
              : undefined
          }
          className="lg:hidden p-1.5 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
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
