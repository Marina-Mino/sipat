"use client";

import { useEffect, useState } from "react";
import { Images } from "lucide-react";
import { loadDemoCase, type DemoCaseId } from "@/lib/demo/fixtures";
import { MESSAGES, type Locale } from "@/lib/i18n/messages";

interface DemoSamplesRailProps {
  activeCase: DemoCaseId | "custom" | "forged";
  locale: Locale;
  onSelectDemo: (id: DemoCaseId) => void;
}

const DEMO_IDS: DemoCaseId[] = [
  "tampered-gcash",
  "authentic-gcash",
  "ai-gcash",
  "doctored-news",
];

/**
 * Floating left picture tray for clickable demo sample images with crisp
 * architectural contrast across both Light and Dark themes.
 */
export function DemoSamplesRail({
  activeCase,
  locale,
  onSelectDemo,
}: DemoSamplesRailProps) {
  const [thumbs, setThumbs] = useState<Partial<Record<DemoCaseId, string>>>({});
  const t = MESSAGES[locale];

  useEffect(() => {
    let active = true;
    const createdUrls: string[] = [];

    void Promise.all(
      DEMO_IDS.map(async (id) => {
        const sample = await loadDemoCase(id);
        const blob = new Blob([sample.buffer], { type: sample.mimeType });
        const url = URL.createObjectURL(blob);
        createdUrls.push(url);
        return [id, url] as const;
      })
    ).then((entries) => {
      if (!active) return;
      const next: Partial<Record<DemoCaseId, string>> = {};
      for (const [id, url] of entries) next[id] = url;
      setThumbs(next);
    });

    return () => {
      active = false;
      for (const url of createdUrls) URL.revokeObjectURL(url);
    };
  }, []);

  const labels: Record<DemoCaseId, string> = {
    "tampered-gcash": t.demoTampered,
    "authentic-gcash": t.demoAuthentic,
    "ai-gcash": t.demoAiFake,
    "doctored-news": t.demoViral,
  };

  return (
    <aside
      aria-label="Demo sample pictures"
      style={{
        backgroundColor: "var(--tray-bg)",
        borderColor: "var(--tray-border)",
        boxShadow: "var(--tray-shadow)",
      }}
      className="hidden md:flex flex-col gap-1.5 w-[108px] p-2 rounded-2xl backdrop-blur-xl border select-none transition-colors"
    >
      <div className="flex items-center gap-1.5 px-1 pt-0.5 text-[11.5px] font-semibold text-[var(--text-primary)]">
        <Images
          className="w-3.5 h-3.5 shrink-0"
          style={{ color: "var(--radar-green)" }}
        />
        <span className="truncate">{t.demoSamplesTitle}</span>
      </div>

      <div className="flex flex-col gap-1.5">
        {DEMO_IDS.map((id) => {
          const isActive = activeCase === id;
          const src = thumbs[id];
          return (
            <button
              key={id}
              id={`demo-tab-${id}`}
              type="button"
              onClick={() => onSelectDemo(id)}
              style={
                isActive
                  ? {
                      borderColor: "var(--radar-green)",
                      backgroundColor: "var(--bg-hover)",
                    }
                  : {
                      backgroundColor: "var(--tray-tile-bg)",
                      borderColor: "var(--border-hairline)",
                    }
              }
              className={`group flex flex-col items-center gap-1 p-1.5 rounded-xl border transition-all cursor-pointer ${
                isActive
                  ? "border-[1.5px] shadow-[0_2px_12px_rgba(93,214,44,0.18)]"
                  : "hover:border-[var(--border-strong)]"
              }`}
            >
              <div className="relative w-full h-[44px] rounded-lg overflow-hidden bg-[var(--bg-stage)] border border-[var(--border-hairline)]">
                {src ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={src}
                    alt={labels[id]}
                    className="w-full h-full object-cover object-top transition-transform duration-200 group-hover:scale-105"
                  />
                ) : (
                  <div className="w-full h-full bg-[var(--bg-subtle)] animate-pulse" />
                )}
                {isActive && (
                  <span
                    className="absolute top-1 right-1 w-2 h-2 rounded-full ring-1 ring-white/70"
                    style={{ backgroundColor: "var(--radar-green)" }}
                  />
                )}
              </div>
              <span
                className={`text-[11.5px] leading-tight truncate max-w-full ${
                  isActive
                    ? "text-[var(--text-primary)] font-semibold"
                    : "text-[var(--text-secondary)] font-medium group-hover:text-[var(--text-primary)]"
                }`}
              >
                {labels[id]}
              </span>
            </button>
          );
        })}
      </div>
    </aside>
  );
}
