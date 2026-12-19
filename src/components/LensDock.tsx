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

const LIQUID_SPRING = {
  type: "spring" as const,
  stiffness: 420,
  damping: 28,
  mass: 0.72,
};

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
  const gainPct = Math.round(((gain - 6) / (48 - 6)) * 100);

  return (
    <motion.div
      initial={{ opacity: 0, y: 12, scale: 0.97 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={LIQUID_SPRING}
      className="pointer-events-auto ios-glass-dock flex flex-wrap items-center justify-center gap-1.5 sm:gap-2 px-2.5 py-1.5 rounded-full select-none transition-colors"
      role="toolbar"
      aria-label="Forensic lens controls"
    >
      {/* 4 Forensic Lenses with sliding green liquid-glass bubble */}
      <div
        className="flex items-center gap-0.5 p-0.5 rounded-full"
        style={{ backgroundColor: "var(--dock-well)" }}
      >
        {LENS_ORDER.map((lens, idx) => {
          const isActive = activeLens === lens;
          return (
            <button
              key={lens}
              id={`lens-btn-${lens}`}
              type="button"
              title={`${t.lenses[lens].hint} (${idx + 1})`}
              onClick={() => onSelectLens(lens)}
              style={isActive ? { color: "var(--bubble-text)" } : undefined}
              className={`relative px-3 py-1 text-[12px] font-medium rounded-full transition-colors cursor-pointer ${
                isActive
                  ? ""
                  : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              {isActive && (
                <motion.span
                  layoutId="active-lens-bubble"
                  transition={LIQUID_SPRING}
                  className="absolute inset-0 rounded-full ios-green-bubble"
                />
              )}
              <span className="relative z-10">{t.lenses[lens].label}</span>
            </button>
          );
        })}
      </div>

      <span className="hidden sm:block h-4 w-px bg-[var(--border-hairline)]" />

      {/* 3 Viewing Modes with matching glass bubble */}
      <div
        className="flex items-center gap-0.5 p-0.5 rounded-full"
        style={{ backgroundColor: "var(--dock-well)" }}
      >
        {MODE_ORDER.map((mode) => {
          const isActive = viewMode === mode;
          return (
            <button
              key={mode}
              id={`mode-btn-${mode}`}
              type="button"
              onClick={() => onSelectMode(mode)}
              className={`relative px-2.5 py-1 text-[12px] font-medium rounded-full transition-colors cursor-pointer ${
                isActive
                  ? "text-[var(--text-primary)]"
                  : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              {isActive && (
                <motion.span
                  layoutId="active-mode-bubble"
                  transition={LIQUID_SPRING}
                  style={{
                    backgroundColor: "var(--mode-bubble-bg)",
                    borderColor: "var(--mode-bubble-border)",
                  }}
                  className="absolute inset-0 rounded-full border"
                />
              )}
              <span className="relative z-10">{t.modes[mode]}</span>
            </button>
          );
        })}
      </div>

      <span className="hidden sm:block h-4 w-px bg-[var(--border-hairline)]" />

      {/* Precision Gain slider */}
      <label className="flex items-center gap-2 pl-1 pr-2 text-[12px] font-medium text-[var(--text-secondary)]">
        <span>{t.gain}</span>
        <input
          id="gain-slider"
          type="range"
          min={6}
          max={48}
          step={1}
          value={gain}
          onChange={(e) => onChangeGain(Number(e.target.value))}
          style={{
            background: `linear-gradient(90deg, var(--radar-green) 0%, var(--radar-green) ${gainPct}%, var(--slider-track-rest) ${gainPct}%, var(--slider-track-rest) 100%)`,
          }}
          className="sipat-slider w-20 sm:w-24"
          aria-label="Forensic filter gain"
        />
        <span
          className="tabular-nums text-[11.5px] font-semibold w-7 text-right"
          style={{ color: "var(--radar-green)" }}
        >
          {gain}×
        </span>
      </label>
    </motion.div>
  );
}
