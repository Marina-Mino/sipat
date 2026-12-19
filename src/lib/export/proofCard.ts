import type { HotspotPin, LensId } from "../forensics/types";
import { MESSAGES, type Locale } from "../i18n/messages";

export interface ProofCardInput {
  originalCanvas: HTMLCanvasElement;
  forensicCanvas: HTMLCanvasElement;
  activeLens: LensId;
  gain: number;
  fileName: string;
  verdictTitle: string;
  verdictLevel: "clean" | "suspicious" | "strong";
  bullets: string[];
  hotspots: HotspotPin[];
  locale: Locale;
}

function drawContained(
  ctx: CanvasRenderingContext2D,
  src: HTMLCanvasElement,
  dx: number,
  dy: number,
  dw: number,
  dh: number
): { x: number; y: number; w: number; h: number } {
  const scale = Math.min(dw / src.width, dh / src.height);
  const w = src.width * scale;
  const h = src.height * scale;
  const x = dx + (dw - w) / 2;
  const y = dy + (dh - h) / 2;
  ctx.drawImage(src, x, y, w, h);
  return { x, y, w, h };
}

function wrapLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const words = text.split(" ");
  const lines: string[] = [];
  let cur = "";
  for (const word of words) {
    const test = cur ? `${cur} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && cur) {
      lines.push(cur);
      cur = word;
    } else {
      cur = test;
    }
  }
  if (cur) lines.push(cur);
  return lines;
}

/**
 * Generates a clean 1280x780 side-by-side Proof Card PNG (Original with anomaly
 * boxes | Active X-Ray view | Concrete deterministic findings) and downloads it.
 */
export function exportProofCardPng(input: ProofCardInput): void {
  const W = 1280;
  const H = 780;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  const t = MESSAGES[input.locale];

  // Matte obsidian backdrop
  ctx.fillStyle = "#090B0E";
  ctx.fillRect(0, 0, W, H);

  // Header bar
  ctx.fillStyle = "#101318";
  ctx.fillRect(0, 0, W, 68);
  ctx.strokeStyle = "rgba(255,255,255,0.08)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0, 68.5);
  ctx.lineTo(W, 68.5);
  ctx.stroke();

  // Wordmark + verdict status
  ctx.fillStyle = "#EEF1F5";
  ctx.font = "700 22px system-ui, -apple-system, sans-serif";
  ctx.textAlign = "left";
  ctx.fillText("Sipat", 32, 42);

  const dotColor =
    input.verdictLevel === "strong"
      ? "#F43F5E"
      : input.verdictLevel === "suspicious"
        ? "#F59E0B"
        : "#10B981";

  ctx.beginPath();
  ctx.arc(122, 35, 5, 0, Math.PI * 2);
  ctx.fillStyle = dotColor;
  ctx.fill();

  ctx.fillStyle = "#EEF1F5";
  ctx.font = "600 16px system-ui, -apple-system, sans-serif";
  ctx.fillText(input.verdictTitle, 136, 40);

  ctx.fillStyle = "#667082";
  ctx.font = "500 13px ui-monospace, SFMono-Regular, monospace";
  ctx.textAlign = "right";
  const stamp = new Date().toISOString().replace("T", " ").slice(0, 16) + " UTC";
  ctx.fillText(`${input.fileName}  ·  ${stamp}`, W - 32, 40);

  // Two visual stages (Left: Original + boxes, Center: Active X-Ray)
  const panelTop = 104;
  const panelH = 592;
  const imgColW = 410;

  ctx.fillStyle = "#9AA3B2";
  ctx.font = "500 13px system-ui, -apple-system, sans-serif";
  ctx.textAlign = "left";
  ctx.fillText("Original", 32, 94);
  ctx.fillText(
    `${t.lenses[input.activeLens].label} X-Ray (${input.gain}×)`,
    466,
    94
  );
  ctx.fillText("Verified Findings", 912, 94);

  // Left: Original
  const origRect = drawContained(
    ctx,
    input.originalCanvas,
    32,
    panelTop,
    imgColW,
    panelH
  );

  // Draw crisp anomaly callout boxes on Original
  input.hotspots.forEach((pin, idx) => {
    const bx = origRect.x + pin.x * origRect.w;
    const by = origRect.y + pin.y * origRect.h;
    const bw = pin.w * origRect.w;
    const bh = pin.h * origRect.h;

    ctx.strokeStyle = pin.severity === "high" ? "#F43F5E" : "#F59E0B";
    ctx.lineWidth = 2;
    ctx.strokeRect(bx, by, bw, bh);

    ctx.fillStyle = pin.severity === "high" ? "#F43F5E" : "#F59E0B";
    ctx.beginPath();
    ctx.arc(bx, by, 10, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#FFFFFF";
    ctx.font = "700 11px ui-monospace, monospace";
    ctx.textAlign = "center";
    ctx.fillText(String(idx + 1), bx, by + 4);
  });

  // Center: X-Ray forensic canvas
  drawContained(ctx, input.forensicCanvas, 466, panelTop, imgColW, panelH);

  // Right vertical divider + Evidence bullets
  ctx.strokeStyle = "rgba(255,255,255,0.08)";
  ctx.beginPath();
  ctx.moveTo(896.5, 68);
  ctx.lineTo(896.5, H - 52);
  ctx.stroke();

  let cursorY = 128;
  ctx.textAlign = "left";
  const safeBullets =
    input.bullets.length > 0 ? input.bullets : [t.verdict.clean];

  for (const bullet of safeBullets.slice(0, 7)) {
    ctx.beginPath();
    ctx.arc(918, cursorY - 5, 3.5, 0, Math.PI * 2);
    ctx.fillStyle = dotColor;
    ctx.fill();

    ctx.fillStyle = "#E2E8F0";
    ctx.font = "500 14px system-ui, -apple-system, sans-serif";
    const wrapped = wrapLines(ctx, bullet, 326);
    for (const line of wrapped) {
      ctx.fillText(line, 932, cursorY);
      cursorY += 21;
    }
    cursorY += 12;
  }

  // Honest caveat footnote
  ctx.fillStyle = "#667082";
  ctx.font = "400 12px system-ui, -apple-system, sans-serif";
  const noteLines = wrapLines(ctx, t.verdict.honestFootnote, 340);
  let noteY = H - 108;
  for (const line of noteLines) {
    ctx.fillText(line, 912, noteY);
    noteY += 18;
  }

  // Footer
  ctx.strokeStyle = "rgba(255,255,255,0.08)";
  ctx.beginPath();
  ctx.moveTo(0, H - 52.5);
  ctx.lineTo(W, H - 52.5);
  ctx.stroke();

  ctx.fillStyle = "#667082";
  ctx.font = "500 12px system-ui, -apple-system, sans-serif";
  ctx.textAlign = "left";
  ctx.fillText(t.proofFooter, 32, H - 22);

  canvas.toBlob((blob) => {
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    const slug = input.fileName.replace(/\.[^.]+$/, "").replace(/[^a-z0-9-_]+/gi, "-");
    a.href = url;
    a.download = `sipat-proof-${slug || "report"}.png`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }, "image/png");
}
