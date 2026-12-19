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

  // Normalized loupe center [0..1] over the displayed image
  const [loupe, setLoupe] = useState({ cx: 0.52, cy: 0.41 });
  const [loupeRadius, setLoupeRadius] = useState(96);
  const [splitRatio, setSplitRatio] = useState(0.5);
  const [displaySize, setDisplaySize] = useState({ width: 0, height: 0 });

  const isDraggingLoupeRef = useRef(false);
  const isDraggingSplitRef = useRef(false);
  const loupePosRef = useRef({ cx: 0.52, cy: 0.41 });
  const springRafRef = useRef<number | null>(null);

  const t = MESSAGES[locale];

  // Fit the image cleanly inside the darkroom stage with generous breathing room
  // above the floating bottom LensDock (zero overlap).
  const recomputeDisplaySize = useCallback(() => {
    const el = containerRef.current;
    if (!el || !originalCanvas) return;
    const padX = 56;
    const padTop = 36;
    const padBottom = 98; // Reserve clean clearance for floating LensDock
    const availW = Math.max(180, el.clientWidth - padX * 2);
    const availH = Math.max(200, el.clientHeight - padTop - padBottom);
    const scale = Math.min(
      availW / originalCanvas.width,
      availH / originalCanvas.height
    );
    setDisplaySize({
      width: Math.max(1, Math.round(originalCanvas.width * scale)),
      height: Math.max(1, Math.round(originalCanvas.height * scale)),
    });
  }, [originalCanvas]);

  useEffect(() => {
    recomputeDisplaySize();
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => recomputeDisplaySize());
    ro.observe(el);
    return () => ro.disconnect();
  }, [recomputeDisplaySize]);

  // Smooth spring glide whenever a pin or drawer finding is clicked (or new image loads)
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

      const nx = Math.min(0.96, Math.max(0.04, cur.cx + vx));
      const ny = Math.min(0.96, Math.max(0.04, cur.cy + vy));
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

  // 60fps Canvas Compositing — zero heavy math per frame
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

    // Draw base original image
    ctx.drawImage(originalCanvas, 0, 0, W, H);

    // Draw forensic X-Ray overlay according to active view mode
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
        // Circular optical X-Ray Loupe
        const lx = loupe.cx * W;
        const ly = loupe.cy * H;
        ctx.save();
        ctx.beginPath();
        ctx.arc(lx, ly, loupeRadius, 0, Math.PI * 2);
        ctx.clip();

        ctx.drawImage(forensicCanvas, 0, 0, W, H);

        // Inside the optical loupe, delicately frame detected hotspot boxes in surgical crimson
        for (const h of hotspots) {
          const bx = h.x * W;
          const by = h.y * H;
          const bw = h.w * W;
          const bh = h.h * H;
          ctx.strokeStyle =
            h.severity === "high"
              ? "rgba(244, 63, 94, 0.88)"
              : "rgba(245, 158, 11, 0.85)";
          ctx.lineWidth = 1.25;
          ctx.strokeRect(bx, by, bw, bh);
        }

        // Subtle optical glass inner rim vignette
        const glassGrad = ctx.createRadialGradient(
          lx,
          ly,
          loupeRadius * 0.72,
          lx,
          ly,
          loupeRadius
        );
        glassGrad.addColorStop(0, "rgba(0,0,0,0)");
        glassGrad.addColorStop(1, "rgba(0,0,0,0.34)");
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
    const delta = e.deltaY > 0 ? -8 : 8;
    setLoupeRadius((r) => Math.min(188, Math.max(60, r + delta)));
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
      className="relative flex-1 h-full darkroom-stage flex items-center justify-center overflow-hidden pb-16 pt-4 px-6 select-none"
    >
      {/* Main Framed Image Surface */}
      {displaySize.width > 0 ? (
        <div
          className="relative shrink-0 rounded-[4px]"
          style={{
            width: displaySize.width,
            height: displaySize.height,
            boxShadow:
              "0 26px 70px rgba(0, 0, 0, 0.78), 0 0 0 1px rgba(255, 255, 255, 0.07)",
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
            className={`block rounded-[4px] ${
              viewMode === "loupe"
                ? "cursor-crosshair"
                : viewMode === "split"
                  ? "cursor-ew-resize"
                  : "cursor-default"
            }`}
          />

          {/* Machined-Silver Optical Loupe Bezel (pure SVG hardware aesthetic) */}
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
                filter: "drop-shadow(0 10px 24px rgba(0, 0, 0, 0.72))",
              }}
            >
              <defs>
                <linearGradient
                  id="sipat-bezel-metal"
                  x1="0%"
                  y1="0%"
                  x2="100%"
                  y2="100%"
                >
                  <stop offset="0%" stopColor="#E6EBF2" />
                  <stop offset="35%" stopColor="#94A0B2" />
                  <stop offset="70%" stopColor="#5B6575" />
                  <stop offset="100%" stopColor="#D4DCE8" />
                </linearGradient>
                <linearGradient
                  id="sipat-bezel-inner"
                  x1="100%"
                  y1="0%"
                  x2="0%"
                  y2="100%"
                >
                  <stop offset="0%" stopColor="#262D38" />
                  <stop offset="100%" stopColor="#B8C2D1" />
                </linearGradient>
              </defs>

              {/* Outer brushed metallic ring */}
              <circle
                cx={svgCenter}
                cy={svgCenter}
                r={loupeRadius + 5.5}
                fill="none"
                stroke="url(#sipat-bezel-metal)"
                strokeWidth="7"
              />
              {/* Crisp outer hairline */}
              <circle
                cx={svgCenter}
                cy={svgCenter}
                r={loupeRadius + 9}
                fill="none"
                stroke="rgba(255,255,255,0.28)"
                strokeWidth="0.75"
              />
              {/* Inner lens seating bevel */}
              <circle
                cx={svgCenter}
                cy={svgCenter}
                r={loupeRadius + 1.5}
                fill="none"
                stroke="url(#sipat-bezel-inner)"
                strokeWidth="1.5"
              />

              {/* Precision compass tick marks around bezel */}
              {Array.from({ length: 48 }).map((_, i) => {
                const angle = (i * 360) / 48;
                const rad = (angle * Math.PI) / 180;
                const isMajor = i % 6 === 0;
                const rInner = loupeRadius + (isMajor ? 2.5 : 4.2);
                const rOuter = loupeRadius + 8.3;
                return (
                  <line
                    key={i}
                    x1={svgCenter + Math.cos(rad) * rInner}
                    y1={svgCenter + Math.sin(rad) * rInner}
                    x2={svgCenter + Math.cos(rad) * rOuter}
                    y2={svgCenter + Math.sin(rad) * rOuter}
                    stroke={
                      isMajor
                        ? "rgba(15, 23, 42, 0.72)"
                        : "rgba(15, 23, 42, 0.36)"
                    }
                    strokeWidth={isMajor ? "1.1" : "0.7"}
                  />
                );
              })}

              {/* Subtle bottom rim readout badge */}
              <g
                transform={`translate(${svgCenter}, ${svgCenter + loupeRadius + 20})`}
              >
                <rect
                  x={-50}
                  y={-9.5}
                  width={100}
                  height={19}
                  rx={4.5}
                  fill="rgba(16, 19, 24, 0.92)"
                  stroke="rgba(255,255,255,0.14)"
                  strokeWidth="0.8"
                />
                <text
                  x={0}
                  y={3.5}
                  textAnchor="middle"
                  fill="#CBD5E1"
                  fontSize="9.5"
                  fontFamily="var(--font-geist-mono), monospace"
                >
                  {t.lenses[activeLens].label.toUpperCase()} · {gain}×
                </text>
              </g>
            </svg>
          )}

          {/* Split Curtain Divider */}
          {viewMode === "split" && forensicCanvas && !isPeekingOriginal && (
            <div
              className="pointer-events-none absolute top-0 bottom-0 z-10"
              style={{ left: `${splitRatio * 100}%` }}
            >
              <div className="absolute top-0 bottom-0 -left-px w-px bg-white/75 shadow-[0_0_8px_rgba(0,0,0,0.9)]" />
              <div className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 w-6 h-10 rounded-full bg-[#13171F] border border-white/25 flex items-center justify-center shadow-lg">
                <GripVertical className="w-3.5 h-3.5 text-white/80" />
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
                className={`absolute -translate-x-1/2 -translate-y-1/2 z-20 w-5 h-5 rounded-full text-[10px] font-mono font-semibold flex items-center justify-center transition-transform cursor-pointer shadow-[0_2px_10px_rgba(0,0,0,0.75)] ${
                  pin.severity === "high"
                    ? "bg-[#F43F5E] text-white"
                    : "bg-[#F59E0B] text-[#090B0E]"
                } ${isSelected ? "scale-125 ring-2 ring-white/80" : "hover:scale-115"}`}
              >
                {pin.index}
              </button>
            );
          })}

          {/* Subtle pixel-computing status chip */}
          {isAnalyzingPixels && (
            <div className="absolute top-3 left-3 z-20 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#101318]/90 border border-white/10 text-[11.5px] text-[var(--text-secondary)]">
              <Loader2 className="w-3 h-3 animate-spin" />
              {t.analyzingPixels}
            </div>
          )}
        </div>
      ) : (
        <div className="inline-flex items-center gap-2 text-[13px] text-[var(--text-muted)]">
          <Loader2 className="w-4 h-4 animate-spin" />
          {t.analyzingPixels}
        </div>
      )}

      {/* Peek-Original Hint Indicator */}
      {isPeekingOriginal && (
        <div className="pointer-events-none absolute top-4 left-1/2 -translate-x-1/2 z-30 px-2.5 py-1 rounded-md bg-[#101318]/92 border border-white/14 text-[11.5px] font-mono text-[var(--text-primary)]">
          Original (Space)
        </div>
      )}

      {/* Global Drag-and-Drop Overlay */}
      {isDraggingFile && (
        <div className="pointer-events-none absolute inset-3 z-40 rounded-xl border border-dashed border-white/30 bg-[#090B0E]/88 backdrop-blur-sm flex flex-col items-center justify-center gap-2 text-center">
          <Upload className="w-6 h-6 text-[var(--text-primary)]" />
          <p className="text-[15px] font-medium text-[var(--text-primary)]">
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
