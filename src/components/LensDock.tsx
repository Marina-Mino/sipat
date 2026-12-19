"use client";

import { motion } from "motion/react";
import type { LensId, ViewMode } from "@/lib/forensics/types";
import { MESSAGES, type Locale } from "@/lib/i18n/messages";

interface LensDockProps {
  activeLens: LensId;
  viewMode: ViewMode;
  gain: number;
  locale: Locale;
  onSelectLens: (lens: LensId) => void;
  onSelectMode: (mode: ViewMode) => void;
  onChangeGain: (gain: number) => void;
}

const LENS_ORDER: LensId[] = ["ela", "coverup", "noise", "chroma"];
const MODE_ORDER: ViewMode[] = ["loupe", "split", "full"];

export function LensDock({
  activeLens,
  viewMode,
  gain,
  locale,
  onSelectLens,
  onSelectMode,
  onChangeGain,
}: LensDockProps) {
  const t = MESSAGES[locale];

  return (
    <div
      className="pointer-events-auto flex flex-wrap items-center justify-center gap-1.5 sm:gap-2 px-2.5 py-1.5 rounded-lg border border-white/10 bg-[var(--bg-dock)] backdrop-blur-md shadow-[0_14px_36px_rgba(0,0,0,0.72),inset_0_1px_0_rgba(255,255,255,0.06)] select-none"
      role="toolbar"
      aria-label="Forensic lens controls"
    >
      {/* 4 Forensic Lenses */}
      <div className="flex items-center gap-0.5">
        {LENS_ORDER.map((lens, idx) => {
          const isActive = activeLens === lens;
          return (
            <button
              key={lens}
              id={`lens-btn-${lens}`}
              type="button"
              title={`${t.lenses[lens].hint} (${idx + 1})`}
              onClick={() => onSelectLens(lens)}
              className={`relative px-2.5 py-1 text-[12px] font-medium rounded-md transition-colors cursor-pointer ${
                isActive
                  ? "text-[var(--text-primary)]"
                  : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              {isActive && (
                <motion.span
                  layoutId="active-lens-pill"
                  transition={{ type: "spring", stiffness: 520, damping: 38 }}
                  className="absolute inset-0 rounded-md bg-[#222936] border border-white/12"
                />
              )}
              <span className="relative z-10">{t.lenses[lens].label}</span>
            </button>
          );
        })}
      </div>

      <span className="hidden sm:block h-4 w-px bg-[var(--border-hairline)]" />

      {/* 3 Viewing Modes */}
      <div className="flex items-center gap-0.5">
        {MODE_ORDER.map((mode) => {
          const isActive = viewMode === mode;
          return (
            <button
              key={mode}
              id={`mode-btn-${mode}`}
              type="button"
              onClick={() => onSelectMode(mode)}
              className={`relative px-2 py-1 text-[12px] font-medium rounded-md transition-colors cursor-pointer ${
                isActive
                  ? "text-[var(--text-primary)]"
                  : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              {isActive && (
                <motion.span
                  layoutId="active-mode-pill"
                  transition={{ type: "spring", stiffness: 520, damping: 38 }}
                  className="absolute inset-0 rounded-md bg-white/[0.08]"
                />
              )}
              <span className="relative z-10">{t.modes[mode]}</span>
            </button>
          );
        })}
      </div>

      <span className="hidden sm:block h-4 w-px bg-[var(--border-hairline)]" />

      {/* Precision Gain Slider */}
      <label className="flex items-center gap-2 pl-1 pr-1.5 text-[12px] text-[var(--text-secondary)]">
        <span>{t.gain}</span>
        <input
          id="gain-slider"
          type="range"
          min={6}
          max={48}
          step={1}
          value={gain}
          onChange={(e) => onChangeGain(Number(e.target.value))}
          className="sipat-slider w-20 sm:w-24"
          aria-label="Forensic filter gain"
        />
        <span className="font-mono tabular-nums text-[11px] text-[var(--text-muted)] w-7 text-right">
          {gain}×
        </span>
      </label>
    </div>
  );
}
