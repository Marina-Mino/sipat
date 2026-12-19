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
  "doctored-news",
];

/**
 * Dedicated floating thumbnail tray for demo sample pictures — visually
 * separated from TopBar features so users immediately recognize these as
 * clickable example images to try.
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
    "doctored-news": t.demoViral,
  };

  return (
    <aside
      aria-label="Demo sample pictures"
      className="hidden md:flex flex-col gap-2 w-[104px] p-2 rounded-2xl bg-[#111511]/82 backdrop-blur-xl border border-white/[0.1] shadow-[0_14px_34px_rgba(0,0,0,0.6),inset_0_1px_0_rgba(255,255,255,0.12)] select-none"
    >
      <div className="flex items-center gap-1.5 px-1 pt-0.5 text-[10.5px] font-medium text-[var(--text-secondary)]">
        <Images className="w-3 h-3 text-[#5DD62C] shrink-0" />
        <span className="truncate">{t.demoSamplesTitle}</span>
      </div>

      <div className="flex flex-col gap-2">
        {DEMO_IDS.map((id) => {
          const isActive = activeCase === id;
          const src = thumbs[id];
          return (
            <button
              key={id}
              id={`demo-tab-${id}`}
              type="button"
              onClick={() => onSelectDemo(id)}
              className={`group flex flex-col items-center gap-1 p-1 rounded-xl border transition-all cursor-pointer ${
                isActive
                  ? "bg-[#337418]/30 border-[#5DD62C]/70 shadow-[0_0_16px_rgba(93,214,44,0.22)]"
                  : "bg-white/[0.03] border-white/[0.07] hover:border-[#5DD62C]/35 hover:bg-white/[0.06]"
              }`}
            >
              <div className="relative w-full h-[54px] rounded-lg overflow-hidden bg-[#0B0D0B] border border-white/[0.06]">
                {src ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={src}
                    alt={labels[id]}
                    className="w-full h-full object-cover object-top transition-transform duration-200 group-hover:scale-105"
                  />
                ) : (
                  <div className="w-full h-full bg-white/[0.04] animate-pulse" />
                )}
                {isActive && (
                  <span className="absolute top-1 right-1 w-2 h-2 rounded-full bg-[#5DD62C] shadow-[0_0_8px_#5DD62C]" />
                )}
              </div>
              <span
                className={`text-[11px] font-medium leading-tight truncate max-w-full ${
                  isActive
                    ? "text-[#F8F8F8]"
                    : "text-[var(--text-secondary)] group-hover:text-white"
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
