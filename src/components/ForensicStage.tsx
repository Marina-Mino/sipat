"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type WheelEvent as ReactWheelEvent,
} from "react";
import { GripVertical, Loader2, Upload } from "lucide-react";
import type { HotspotPin, LensId, ViewMode } from "@/lib/forensics/types";
import { MESSAGES, type Locale } from "@/lib/i18n/messages";

export interface StagePin {
  id: string;
  index: number;
  cx: number;
  cy: number;
  x: number;
  y: number;
  w: number;
  h: number;
  severity: "high" | "medium";
  label: string;
  recommendedLens?: LensId;
}

interface ForensicStageProps {
  originalCanvas: HTMLCanvasElement | null;
  forensicCanvas: HTMLCanvasElement | null;
  activeLens: LensId;
  viewMode: ViewMode;
  gain: number;
  pins: StagePin[];
  activePinId: string | null;
  focusTarget: { cx: number; cy: number; nonce: number } | null;
  isPeekingOriginal: boolean;
  isAnalyzingPixels: boolean;
  isDraggingFile: boolean;
  locale: Locale;
  onSelectPin: (pin: StagePin) => void;
  hotspots: HotspotPin[];
}

export function ForensicStage({
  originalCanvas,
  forensicCanvas,
  activeLens,
  viewMode,
  gain,
  pins,
  activePinId,
  focusTarget,
  isPeekingOriginal,
  isAnalyzingPixels,
  isDraggingFile,
  locale,
  onSelectPin,
  hotspots,
}: ForensicStageProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const displayCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const [loupe, setLoupe] = useState({ cx: 0.5, cy: 0.42 });
  const [loupeRadius, setLoupeRadius] = useState(82);
  const [splitRatio, setSplitRatio] = useState(0.5);
  const [displaySize, setDisplaySize] = useState({ width: 0, height: 0 });

  const isDraggingLoupeRef = useRef(false);
  const isDraggingSplitRef = useRef(false);
  const loupePosRef = useRef({ cx: 0.5, cy: 0.42 });
  const springRafRef = useRef<number | null>(null);
  const userResizedLoupeRef = useRef(false);

  const t = MESSAGES[locale];

  // Fit specimen cleanly above the iOS liquid-glass dock and clear of the left DemoSamplesRail
  const recomputeDisplaySize = useCallback(() => {
    const el = containerRef.current;
    if (!el || !originalCanvas) return;
    const isWide = el.clientWidth >= 768;
    const padLeft = isWide ? 132 : 28;
    const padRight = isWide ? 44 : 28;
    const padTop = 20;
    const padBottom = 86;
    const availW = Math.max(160, el.clientWidth - padLeft - padRight);
    const availH = Math.max(180, el.clientHeight - padTop - padBottom);
    const scale = Math.min(
      availW / originalCanvas.width,
      availH / originalCanvas.height
    );
    const w = Math.max(1, Math.round(originalCanvas.width * scale));
    const h = Math.max(1, Math.round(originalCanvas.height * scale));
    setDisplaySize({ width: w, height: h });

    if (!userResizedLoupeRef.current) {
      setLoupeRadius(Math.min(92, Math.max(58, Math.round(Math.min(w, h) * 0.27))));
    }
  }, [originalCanvas]);

  useEffect(() => {
    recomputeDisplaySize();
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => recomputeDisplaySize());
    ro.observe(el);
    return () => ro.disconnect();
  }, [recomputeDisplaySize]);

  // Smooth spring glide when clicking Anomaly Pins or drawer findings
  useEffect(() => {
    if (!focusTarget) return;
    if (springRafRef.current !== null) {
      cancelAnimationFrame(springRafRef.current);
    }

    let vx = 0;
    let vy = 0;
    const stiffness = 0.16;
    const damping = 0.72;

    const step = () => {
      const cur = loupePosRef.current;
      const dx = focusTarget.cx - cur.cx;
      const dy = focusTarget.cy - cur.cy;
      vx = (vx + dx * stiffness) * damping;
      vy = (vy + dy * stiffness) * damping;

      const nx = Math.min(0.95, Math.max(0.05, cur.cx + vx));
      const ny = Math.min(0.95, Math.max(0.05, cur.cy + vy));
      loupePosRef.current = { cx: nx, cy: ny };
      setLoupe({ cx: nx, cy: ny });

      if (Math.hypot(dx, dy) > 0.002 || Math.hypot(vx, vy) > 0.001) {
        springRafRef.current = requestAnimationFrame(step);
      } else {
        loupePosRef.current = { cx: focusTarget.cx, cy: focusTarget.cy };
        setLoupe({ cx: focusTarget.cx, cy: focusTarget.cy });
        springRafRef.current = null;
      }
    };

    springRafRef.current = requestAnimationFrame(step);
    return () => {
      if (springRafRef.current !== null) {
        cancelAnimationFrame(springRafRef.current);
      }
    };
  }, [focusTarget]);

  // 60fps Canvas Compositing — zero pixel math per frame
  useEffect(() => {
    const canvas = displayCanvasRef.current;
    if (!canvas || !originalCanvas || displaySize.width === 0) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const targetW = Math.round(displaySize.width * dpr);
    const targetH = Math.round(displaySize.height * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.save();
    ctx.scale(dpr, dpr);
    const W = displaySize.width;
    const H = displaySize.height;

    ctx.clearRect(0, 0, W, H);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";

    ctx.drawImage(originalCanvas, 0, 0, W, H);

    if (forensicCanvas && !isPeekingOriginal) {
      if (viewMode === "full") {
        ctx.drawImage(forensicCanvas, 0, 0, W, H);
      } else if (viewMode === "split") {
        const splitX = Math.round(splitRatio * W);
        ctx.save();
        ctx.beginPath();
        ctx.rect(splitX, 0, W - splitX, H);
        ctx.clip();
        ctx.drawImage(forensicCanvas, 0, 0, W, H);
        ctx.restore();
      } else {
        const lx = loupe.cx * W;
        const ly = loupe.cy * H;
        ctx.save();
        ctx.beginPath();
        ctx.arc(lx, ly, loupeRadius, 0, Math.PI * 2);
        ctx.clip();

        ctx.drawImage(forensicCanvas, 0, 0, W, H);

        // Surgical target boxes inside the optical lens
        for (const h of hotspots) {
          const bx = h.x * W;
          const by = h.y * H;
          const bw = h.w * W;
          const bh = h.h * H;
          ctx.strokeStyle =
            h.severity === "high"
              ? "rgba(251, 75, 103, 0.92)"
              : "rgba(93, 214, 44, 0.88)";
          ctx.lineWidth = 1.4;
          ctx.strokeRect(bx, by, bw, bh);
        }

        // Subtle optical glass inner lens vignette
        const glassGrad = ctx.createRadialGradient(
          lx,
          ly,
          loupeRadius * 0.72,
          lx,
          ly,
          loupeRadius
        );
        glassGrad.addColorStop(0, "rgba(0,0,0,0)");
        glassGrad.addColorStop(1, "rgba(6, 18, 6, 0.36)");
        ctx.fillStyle = glassGrad;
        ctx.fillRect(
          lx - loupeRadius,
          ly - loupeRadius,
          loupeRadius * 2,
          loupeRadius * 2
        );

        ctx.restore();
      }
    }

    ctx.restore();
  }, [
    originalCanvas,
    forensicCanvas,
    displaySize,
    viewMode,
    loupe,
    loupeRadius,
    splitRatio,
    isPeekingOriginal,
    hotspots,
  ]);

  const updatePointerCoord = useCallback(
    (clientX: number, clientY: number) => {
      const canvas = displayCanvasRef.current;
      if (!canvas) return;
      const rect = canvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const nx = Math.min(0.98, Math.max(0.02, (clientX - rect.left) / rect.width));
      const ny = Math.min(0.98, Math.max(0.02, (clientY - rect.top) / rect.height));

      if (viewMode === "split") {
        setSplitRatio(Math.min(0.95, Math.max(0.05, nx)));
      } else if (viewMode === "loupe") {
        if (springRafRef.current !== null) {
          cancelAnimationFrame(springRafRef.current);
          springRafRef.current = null;
        }
        loupePosRef.current = { cx: nx, cy: ny };
        setLoupe({ cx: nx, cy: ny });
      }
    },
    [viewMode]
  );

  const handlePointerDown = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    if (viewMode === "full") return;
    e.currentTarget.setPointerCapture(e.pointerId);
    if (viewMode === "loupe") isDraggingLoupeRef.current = true;
    if (viewMode === "split") isDraggingSplitRef.current = true;
    updatePointerCoord(e.clientX, e.clientY);
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    if (!isDraggingLoupeRef.current && !isDraggingSplitRef.current) return;
    updatePointerCoord(e.clientX, e.clientY);
  };

  const handlePointerUp = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    isDraggingLoupeRef.current = false;
    isDraggingSplitRef.current = false;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  const handleWheel = (e: ReactWheelEvent<HTMLDivElement>) => {
    if (viewMode !== "loupe") return;
    userResizedLoupeRef.current = true;
    const delta = e.deltaY > 0 ? -8 : 8;
    setLoupeRadius((r) => Math.min(180, Math.max(54, r + delta)));
  };

  const loupePxX = loupe.cx * displaySize.width;
  const loupePxY = loupe.cy * displaySize.height;
  const bezelPad = 14;
  const svgSize = (loupeRadius + bezelPad) * 2;
  const svgCenter = loupeRadius + bezelPad;

  return (
    <div
      ref={containerRef}
      onWheel={handleWheel}
      className="relative flex-1 h-full radar-dotted-stage flex items-center justify-center overflow-hidden pb-16 pt-3 md:pl-24 md:pr-6 px-4 select-none"
    >
      {/* Dotted phosphor-green gradient layer */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 radar-dot-field"
      />

      {/* Subtle concentric optical radar rings centered behind specimen */}
      <svg
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 w-full h-full opacity-75"
        preserveAspectRatio="xMidYMid slice"
        viewBox="0 0 1000 700"
      >
        <circle
          cx="525"
          cy="330"
          r="190"
          fill="none"
          stroke="var(--ring-stroke)"
          strokeWidth="1"
          strokeDasharray="3 6"
        />
        <circle
          cx="525"
          cy="330"
          r="310"
          fill="none"
          stroke="var(--ring-stroke)"
          strokeWidth="1"
        />
        <circle
          cx="525"
          cy="330"
          r="430"
          fill="none"
          stroke="var(--ring-stroke)"
          strokeWidth="1"
          strokeDasharray="2 8"
        />
        <line
          x1="525"
          y1="40"
          x2="525"
          y2="620"
          stroke="var(--ring-stroke)"
          strokeWidth="1"
        />
        <line
          x1="160"
          y1="330"
          x2="890"
          y2="330"
          stroke="var(--ring-stroke)"
          strokeWidth="1"
        />
      </svg>

      {/* Precision Optical Specimen Frame */}
      {displaySize.width > 0 ? (
        <div
          className="relative z-10 p-2 rounded-[18px] backdrop-blur-md border transition-colors"
          style={{
            backgroundColor: "var(--frame-bg)",
            borderColor: "var(--frame-border)",
            boxShadow: "var(--frame-shadow)",
          }}
        >
          {/* 4-corner phosphor-green optical viewfinder brackets */}
          <span
            aria-hidden="true"
            style={{ borderColor: "var(--radar-green)" }}
            className="pointer-events-none absolute -top-px -left-px w-4 h-4 rounded-tl-[18px] border-t-2 border-l-2 opacity-80"
          />
          <span
            aria-hidden="true"
            style={{ borderColor: "var(--radar-green)" }}
            className="pointer-events-none absolute -top-px -right-px w-4 h-4 rounded-tr-[18px] border-t-2 border-r-2 opacity-80"
          />
          <span
            aria-hidden="true"
            style={{ borderColor: "var(--radar-green)" }}
            className="pointer-events-none absolute -bottom-px -left-px w-4 h-4 rounded-bl-[18px] border-b-2 border-l-2 opacity-80"
          />
          <span
            aria-hidden="true"
            style={{ borderColor: "var(--radar-green)" }}
            className="pointer-events-none absolute -bottom-px -right-px w-4 h-4 rounded-br-[18px] border-b-2 border-r-2 opacity-80"
          />

          <div
            className="relative shrink-0 rounded-[11px] overflow-visible"
            style={{
              width: displaySize.width,
              height: displaySize.height,
            }}
          >
            <canvas
              ref={displayCanvasRef}
              id="forensic-stage-canvas"
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
              style={{
                width: displaySize.width,
                height: displaySize.height,
                touchAction: "none",
              }}
              className={`block rounded-[11px] ring-1 ring-white/10 ${
                viewMode === "loupe"
                  ? "cursor-crosshair"
                  : viewMode === "split"
                    ? "cursor-ew-resize"
                    : "cursor-default"
              }`}
            />

            {/* Phosphor-Green & Dark Anodized Radar Optical Loupe Bezel */}
            {viewMode === "loupe" && forensicCanvas && !isPeekingOriginal && (
              <svg
                aria-hidden="true"
                width={svgSize}
                height={svgSize}
                viewBox={`0 0 ${svgSize} ${svgSize}`}
                className="pointer-events-none absolute z-10 overflow-visible"
                style={{
                  left: loupePxX - svgCenter,
                  top: loupePxY - svgCenter,
                  filter:
                    "drop-shadow(0 12px 26px rgba(0, 0, 0, 0.78)) drop-shadow(0 0 14px rgba(93, 214, 44, 0.2))",
                }}
              >
                <defs>
                  <linearGradient
                    id="sipat-radar-ring"
                    x1="0%"
                    y1="0%"
                    x2="100%"
                    y2="100%"
                  >
                    <stop offset="0%" stopColor="#3B4739" />
                    <stop offset="35%" stopColor="#1A2219" />
                    <stop offset="70%" stopColor="#2A3728" />
                    <stop offset="100%" stopColor="#5DD62C" stopOpacity="0.65" />
                  </linearGradient>
                </defs>

                {/* Dark anodized machined housing ring */}
                <circle
                  cx={svgCenter}
                  cy={svgCenter}
                  r={loupeRadius + 5.5}
                  fill="none"
                  stroke="url(#sipat-radar-ring)"
                  strokeWidth="7"
                />
                {/* Crisp outer phosphor-green hairline */}
                <circle
                  cx={svgCenter}
                  cy={svgCenter}
                  r={loupeRadius + 9}
                  fill="none"
                  stroke="rgba(93, 214, 44, 0.65)"
                  strokeWidth="1"
                />
                {/* Inner glass lens seating ring */}
                <circle
                  cx={svgCenter}
                  cy={svgCenter}
                  r={loupeRadius + 1.5}
                  fill="none"
                  stroke="rgba(255, 255, 255, 0.25)"
                  strokeWidth="1.2"
                />

                {/* Radar compass ticks */}
                {Array.from({ length: 48 }).map((_, i) => {
                  const angle = (i * 360) / 48;
                  const rad = (angle * Math.PI) / 180;
                  const isMajor = i % 6 === 0;
                  const rInner = loupeRadius + (isMajor ? 2.4 : 4.3);
                  const rOuter = loupeRadius + 8.1;
                  return (
                    <line
                      key={i}
                      x1={svgCenter + Math.cos(rad) * rInner}
                      y1={svgCenter + Math.sin(rad) * rInner}
                      x2={svgCenter + Math.cos(rad) * rOuter}
                      y2={svgCenter + Math.sin(rad) * rOuter}
                      stroke={
                        isMajor
                          ? "rgba(93, 214, 44, 0.9)"
                          : "rgba(248, 248, 248, 0.26)"
                      }
                      strokeWidth={isMajor ? "1.15" : "0.65"}
                    />
                  );
                })}

                {/* Frosted emerald glass rim readout badge */}
                <g
                  transform={`translate(${svgCenter}, ${svgCenter + loupeRadius + 20})`}
                >
                  <rect
                    x={-52}
                    y={-10}
                    width={104}
                    height={20}
                    rx={10}
                    fill="rgba(16, 24, 15, 0.92)"
                    stroke="rgba(93, 214, 44, 0.48)"
                    strokeWidth="1"
                  />
                  <text
                    x={0}
                    y={3.5}
                    textAnchor="middle"
                    fill="#E9FBE1"
                    fontSize="9.5"
                    fontWeight="600"
                    fontFamily="var(--font-sans-ui), system-ui, sans-serif"
                  >
                    {t.lenses[activeLens].label.toUpperCase()} · {gain}×
                  </text>
                </g>
              </svg>
            )}

            {/* Split Curtain Divider (phosphor-green precision beam) */}
            {viewMode === "split" && forensicCanvas && !isPeekingOriginal && (
              <div
                className="pointer-events-none absolute top-0 bottom-0 z-10"
                style={{ left: `${splitRatio * 100}%` }}
              >
                <div className="absolute top-0 bottom-0 -left-px w-[1.5px] bg-[#5DD62C] shadow-[0_0_12px_rgba(93,214,44,0.85)]" />
                <div className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 w-6 h-10 rounded-full bg-[#131B12] border border-[#5DD62C]/65 flex items-center justify-center shadow-[0_0_16px_rgba(93,214,44,0.35)]">
                  <GripVertical className="w-3.5 h-3.5 text-[#5DD62C]" />
                </div>
              </div>
            )}

            {/* Clickable Numbered Anomaly Pins */}
            {pins.map((pin) => {
              const isSelected = activePinId === pin.id;
              const leftPx = pin.x * displaySize.width;
              const topPx = pin.y * displaySize.height;
              return (
                <button
                  key={pin.id}
                  type="button"
                  title={pin.label}
                  onClick={(e) => {
                    e.stopPropagation();
                    onSelectPin(pin);
                  }}
                  style={{
                    left: Math.max(10, Math.min(displaySize.width - 10, leftPx)),
                    top: Math.max(10, Math.min(displaySize.height - 10, topPx)),
                  }}
                  className={`absolute -translate-x-1/2 -translate-y-1/2 z-20 w-5 h-5 rounded-full text-[10.5px] font-semibold flex items-center justify-center transition-transform cursor-pointer shadow-[0_2px_12px_rgba(0,0,0,0.8)] ${
                    pin.severity === "high"
                      ? "bg-[#FB4B67] text-white"
                      : "bg-[#5DD62C] text-[#090F07]"
                  } ${isSelected ? "scale-125 ring-2 ring-white/85" : "hover:scale-115"}`}
                >
                  {pin.index}
                </button>
              );
            })}

            {isAnalyzingPixels && (
              <div className="absolute top-2.5 left-2.5 z-20 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#101610]/90 border border-[#5DD62C]/35 text-[11.5px] text-[#D8F3CD]">
                <Loader2 className="w-3 h-3 animate-spin text-[#5DD62C]" />
                {t.analyzingPixels}
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="relative z-10 inline-flex items-center gap-2 text-[13px] text-[var(--text-secondary)]">
          <Loader2 className="w-4 h-4 animate-spin text-[#5DD62C]" />
          {t.analyzingPixels}
        </div>
      )}

      {/* Peek-Original Hint */}
      {isPeekingOriginal && (
        <div className="pointer-events-none absolute top-3 left-1/2 -translate-x-1/2 z-30 px-3 py-1 rounded-full bg-[#121912]/92 border border-[#5DD62C]/45 text-[11.5px] font-medium text-[#F8F8F8]">
          Original (Space)
        </div>
      )}

      {/* Global Drag-and-Drop Overlay */}
      {isDraggingFile && (
        <div className="pointer-events-none absolute inset-3 z-40 rounded-2xl border border-dashed border-[#5DD62C]/65 bg-[#0A0E0A]/90 backdrop-blur-md flex flex-col items-center justify-center gap-2 text-center shadow-[inset_0_0_60px_rgba(93,214,44,0.12)]">
          <div className="w-11 h-11 rounded-2xl bg-[#337418]/40 border border-[#5DD62C]/50 flex items-center justify-center">
            <Upload className="w-5 h-5 text-[#5DD62C]" />
          </div>
          <p className="text-[15px] font-semibold text-[#F8F8F8]">
            {t.dropToInspect}
          </p>
          <p className="text-[12.5px] text-[var(--text-secondary)]">
            {t.dropSubtitle}
          </p>
        </div>
      )}
    </div>
  );
}
