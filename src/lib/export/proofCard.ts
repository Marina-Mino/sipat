import type {
  HotspotPin,
  LensId,
  SyntheticUiReport,
} from "../forensics/types";
import { MESSAGES, type Locale } from "../i18n/messages";
import type { MetadataReport } from "../metadata";
import type { BaselineAuditResult, ReceiptAuditResult } from "../receipt/types";

export interface ProofCardInput {
  originalCanvas: HTMLCanvasElement;
  forensicCanvas: HTMLCanvasElement;
  activeLens: LensId;
  gain: number;
  fileName: string;
  verdictTitle: string;
  verdictLevel: "clean" | "suspicious" | "strong";
  hotspots: HotspotPin[];
  syntheticUi?: SyntheticUiReport | null;
  metadata: MetadataReport | null;
  receipt: ReceiptAuditResult | null;
  baseline: BaselineAuditResult | null;
  locale: Locale;
  theme: "dark" | "light";
}

interface ProofPalette {
  bg: string;
  chromeBg: string;
  panelBg: string;
  frameBg: string;
  frameBorder: string;
  ledgerBg: string;
  hairline: string;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  radarGreen: string;
  dotColor: string;
  ringColor: string;
  bloomA: string;
  bloomB: string;
  alertColor: string;
  cleanColor: string;
  alertGradStart: string;
  alertGradMid: string;
  alertGradEnd: string;
  alertBorder: string;
  cleanGradStart: string;
  cleanGradMid: string;
  cleanGradEnd: string;
  cleanBorder: string;
  specular: string;
}

const PALETTES: Record<"dark" | "light", ProofPalette> = {
  dark: {
    bg: "#090B09",
    chromeBg: "#0E110E",
    panelBg: "#0D100D",
    frameBg: "rgba(18, 24, 18, 0.88)",
    frameBorder: "rgba(93, 214, 44, 0.28)",
    ledgerBg: "rgba(255, 255, 255, 0.045)",
    hairline: "rgba(255, 255, 255, 0.1)",
    textPrimary: "#F7FAF7",
    textSecondary: "#C0CABD",
    textMuted: "#879484",
    radarGreen: "#5DD62C",
    dotColor: "rgba(93, 214, 44, 0.28)",
    ringColor: "rgba(93, 214, 44, 0.13)",
    bloomA: "rgba(93, 214, 44, 0.18)",
    bloomB: "rgba(51, 116, 24, 0.1)",
    alertColor: "#FF5C77",
    cleanColor: "#5DD62C",
    alertGradStart: "rgba(244, 63, 94, 0.36)",
    alertGradMid: "rgba(159, 18, 57, 0.38)",
    alertGradEnd: "rgba(26, 12, 16, 0.94)",
    alertBorder: "rgba(251, 91, 117, 0.54)",
    cleanGradStart: "rgba(93, 214, 44, 0.3)",
    cleanGradMid: "rgba(42, 108, 20, 0.38)",
    cleanGradEnd: "rgba(13, 23, 12, 0.94)",
    cleanBorder: "rgba(93, 214, 44, 0.48)",
    specular: "rgba(255, 255, 255, 0.22)",
  },
  light: {
    bg: "#E7EFE4",
    chromeBg: "#FFFFFF",
    panelBg: "#F9FBF8",
    frameBg: "rgba(255, 255, 255, 0.92)",
    frameBorder: "rgba(38, 130, 18, 0.34)",
    ledgerBg: "rgba(15, 32, 14, 0.05)",
    hairline: "rgba(15, 32, 14, 0.12)",
    textPrimary: "#0C140C",
    textSecondary: "#334031",
    textMuted: "#586656",
    radarGreen: "#268212",
    dotColor: "rgba(32, 118, 16, 0.32)",
    ringColor: "rgba(32, 118, 16, 0.18)",
    bloomA: "rgba(93, 214, 44, 0.24)",
    bloomB: "rgba(51, 116, 24, 0.12)",
    alertColor: "#CF1D3F",
    cleanColor: "#1B7810",
    alertGradStart: "rgba(244, 63, 94, 0.26)",
    alertGradMid: "rgba(254, 205, 214, 0.72)",
    alertGradEnd: "rgba(255, 244, 246, 0.96)",
    alertBorder: "rgba(207, 29, 63, 0.42)",
    cleanGradStart: "rgba(93, 214, 44, 0.28)",
    cleanGradMid: "rgba(186, 240, 166, 0.68)",
    cleanGradEnd: "rgba(241, 250, 237, 0.96)",
    cleanBorder: "rgba(34, 126, 16, 0.4)",
    specular: "rgba(255, 255, 255, 0.9)",
  },
};

function formatPeso(v: number | null): string {
  if (v === null) return "—";
  return `PHP ${v.toLocaleString("en-PH", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function drawCornerBrackets(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  color: string
) {
  const len = 18;
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 2.5;
  ctx.lineCap = "round";

  // Top-left
  ctx.beginPath();
  ctx.moveTo(x, y + len);
  ctx.arcTo(x, y, x + len, y, r);
  ctx.lineTo(x + len, y);
  ctx.stroke();

  // Top-right
  ctx.beginPath();
  ctx.moveTo(x + w - len, y);
  ctx.arcTo(x + w, y, x + w, y + len, r);
  ctx.lineTo(x + w, y + len);
  ctx.stroke();

  // Bottom-left
  ctx.beginPath();
  ctx.moveTo(x, y + h - len);
  ctx.arcTo(x, y + h, x + len, y + h, r);
  ctx.lineTo(x + len, y + h);
  ctx.stroke();

  // Bottom-right
  ctx.beginPath();
  ctx.moveTo(x + w - len, y + h);
  ctx.arcTo(x + w, y + h, x + w, y + h - len, r);
  ctx.lineTo(x + w, y + h - len);
  ctx.stroke();

  ctx.restore();
}

function drawRadarEmblem(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  theme: "dark" | "light"
) {
  const isLight = theme === "light";
  const accent = isLight ? "#268212" : "#5DD62C";

  ctx.save();
  roundRectPath(ctx, x, y, size, size, 10);
  const bgGrad = ctx.createLinearGradient(x, y, x, y + size);
  if (isLight) {
    bgGrad.addColorStop(0, "#EAF8E4");
    bgGrad.addColorStop(1, "#D2EFC6");
  } else {
    bgGrad.addColorStop(0, "#233D19");
    bgGrad.addColorStop(1, "#0E170C");
  }
  ctx.fillStyle = bgGrad;
  ctx.fill();
  ctx.strokeStyle = isLight ? "rgba(38,130,18,0.42)" : "rgba(93,214,44,0.5)";
  ctx.lineWidth = 1.2;
  ctx.stroke();

  const cx = x + size / 2;
  const cy = y + size / 2;
  const rOuter = size * 0.36;
  const rInner = size * 0.2;

  ctx.strokeStyle = isLight ? "rgba(38,130,18,0.45)" : "rgba(93,214,44,0.45)";
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.arc(cx, cy, rOuter, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = isLight ? "rgba(38,130,18,0.28)" : "rgba(93,214,44,0.28)";
  ctx.beginPath();
  ctx.arc(cx, cy, rInner, 0, Math.PI * 2);
  ctx.stroke();

  // Sweep wedge
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.arc(cx, cy, rOuter, -Math.PI / 2, -Math.PI / 6);
  ctx.closePath();
  ctx.fillStyle = isLight ? "rgba(38,130,18,0.3)" : "rgba(93,214,44,0.34)";
  ctx.fill();

  // Sweep line
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.lineTo(cx, cy - rOuter);
  ctx.strokeStyle = accent;
  ctx.lineWidth = 1.4;
  ctx.stroke();

  // Center + blip dots
  ctx.beginPath();
  ctx.arc(cx, cy, 2.2, 0, Math.PI * 2);
  ctx.fillStyle = accent;
  ctx.fill();

  ctx.beginPath();
  ctx.arc(cx + rOuter * 0.45, cy - rOuter * 0.42, 1.8, 0, Math.PI * 2);
  ctx.fillStyle = isLight ? "#1B7810" : "#9BF574";
  ctx.fill();

  ctx.restore();
}

function drawSpecimenPanel(
  ctx: CanvasRenderingContext2D,
  src: HTMLCanvasElement,
  dx: number,
  dy: number,
  dw: number,
  dh: number,
  pal: ProofPalette
): { x: number; y: number; w: number; h: number } {
  const pad = 12;
  const scale = Math.min((dw - pad * 2) / src.width, (dh - pad * 2) / src.height);
  const imgW = Math.round(src.width * scale);
  const imgH = Math.round(src.height * scale);
  const boxW = imgW + pad * 2;
  const boxH = imgH + pad * 2;
  const boxX = Math.round(dx + (dw - boxW) / 2);
  const boxY = Math.round(dy + (dh - boxH) / 2);
  const imgX = boxX + pad;
  const imgY = boxY + pad;

  // Outer specimen housing with soft shadow
  ctx.save();
  ctx.shadowColor = "rgba(0, 0, 0, 0.36)";
  ctx.shadowBlur = 32;
  ctx.shadowOffsetY = 14;
  roundRectPath(ctx, boxX, boxY, boxW, boxH, 18);
  ctx.fillStyle = pal.frameBg;
  ctx.fill();
  ctx.restore();

  roundRectPath(ctx, boxX, boxY, boxW, boxH, 18);
  ctx.strokeStyle = pal.frameBorder;
  ctx.lineWidth = 1.2;
  ctx.stroke();

  drawCornerBrackets(ctx, boxX, boxY, boxW, boxH, 18, pal.radarGreen);

  // Clipped rounded image
  ctx.save();
  roundRectPath(ctx, imgX, imgY, imgW, imgH, 11);
  ctx.clip();
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(src, imgX, imgY, imgW, imgH);
  ctx.restore();

  roundRectPath(ctx, imgX, imgY, imgW, imgH, 11);
  ctx.strokeStyle = pal.hairline;
  ctx.lineWidth = 1;
  ctx.stroke();

  return { x: imgX, y: imgY, w: imgW, h: imgH };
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

function drawFeatureHeader(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  title: string,
  statusText: string,
  accentColor: string,
  pal: ProofPalette
) {
  // Vertical 3px accent bar matching live EvidenceDrawer
  roundRectPath(ctx, x, y - 13, 3.5, 16, 2);
  ctx.fillStyle = accentColor;
  ctx.fill();

  ctx.textAlign = "left";
  ctx.fillStyle = pal.textPrimary;
  ctx.font = '600 16px "Plus Jakarta Sans", system-ui, -apple-system, sans-serif';
  ctx.fillText(title, x + 13, y);

  ctx.textAlign = "right";
  ctx.fillStyle = accentColor;
  ctx.font = '600 15px "Plus Jakarta Sans", system-ui, -apple-system, sans-serif';
  ctx.fillText(statusText, x + width, y);
}

/**
 * Renders a high-resolution 1600x960 Proof Card onto an HTMLCanvasElement
 * matching Sipat's black/green radar & Light/Dark glass design system.
 */
export function renderProofCardCanvas(
  input: ProofCardInput
): HTMLCanvasElement {
  const W = 1600;
  const H = 960;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;

  const pal = PALETTES[input.theme];
  const t = MESSAGES[input.locale];
  const isManipulated = input.verdictLevel !== "clean";
  const rightPanelX = 1104;
  const stageW = rightPanelX;
  const headerH = 74;
  const footerH = 54;

  // 1. Radar dotted gradient backdrop on left + center visual stage
  ctx.fillStyle = pal.bg;
  ctx.fillRect(0, 0, W, H);

  const stageCx = stageW * 0.5;
  const stageCy = headerH + (H - headerH - footerH) * 0.48;

  const bloomMain = ctx.createRadialGradient(
    stageCx,
    stageCy,
    40,
    stageCx,
    stageCy,
    560
  );
  bloomMain.addColorStop(0, pal.bloomA);
  bloomMain.addColorStop(0.5, pal.bloomB);
  bloomMain.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = bloomMain;
  ctx.fillRect(0, headerH, stageW, H - headerH - footerH);

  // Precision dotted radar matrix with smooth radial falloff
  const dotSpacing = 22;
  ctx.fillStyle = pal.dotColor;
  for (let y = headerH + 14; y < H - footerH - 8; y += dotSpacing) {
    for (let x = 18; x < stageW - 14; x += dotSpacing) {
      const dist = Math.hypot((x - stageCx) / 560, (y - stageCy) / 420);
      if (dist > 1.05) continue;
      const alpha = Math.max(0, 1 - dist * dist);
      ctx.globalAlpha = alpha;
      ctx.beginPath();
      ctx.arc(x, y, input.theme === "light" ? 1.5 : 1.3, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.globalAlpha = 1;

  // Subtle concentric radar range rings behind comparison specimens
  ctx.save();
  ctx.strokeStyle = pal.ringColor;
  ctx.lineWidth = 1.2;
  for (const r of [210, 340, 470]) {
    ctx.beginPath();
    ctx.arc(stageCx, stageCy, r, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();

  // 2. Top Brand Header Strip
  ctx.fillStyle = pal.chromeBg;
  ctx.fillRect(0, 0, W, headerH);

  // Subtle green atmospheric aura behind left brand emblem
  const brandAura = ctx.createRadialGradient(84, 32, 6, 84, 32, 160);
  brandAura.addColorStop(0, "rgba(93, 214, 44, 0.22)");
  brandAura.addColorStop(1, "rgba(93, 214, 44, 0)");
  ctx.fillStyle = brandAura;
  ctx.fillRect(0, 0, 280, headerH);

  ctx.strokeStyle = pal.hairline;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0, headerH + 0.5);
  ctx.lineTo(W, headerH + 0.5);
  ctx.stroke();

  drawRadarEmblem(ctx, 32, 19, 36, input.theme);

  ctx.textAlign = "left";
  ctx.fillStyle = pal.textPrimary;
  ctx.font = '700 24px "Space Grotesk", system-ui, -apple-system, sans-serif';
  ctx.fillText("Sipat", 80, 45);
  const wordW = ctx.measureText("Sipat").width;
  ctx.beginPath();
  ctx.arc(80 + wordW + 7, 42, 3.5, 0, Math.PI * 2);
  ctx.fillStyle = pal.radarGreen;
  ctx.fill();

  ctx.fillStyle = pal.textSecondary;
  ctx.font = '500 14px "Plus Jakarta Sans", system-ui, -apple-system, sans-serif';
  ctx.fillText("Forensic Proof Report", 80 + wordW + 24, 44);

  const stamp = `${new Date().toISOString().replace("T", " ").slice(0, 16)} UTC`;
  ctx.textAlign = "right";
  ctx.fillStyle = pal.textMuted;
  ctx.font = '500 13.5px "Plus Jakarta Sans", system-ui, -apple-system, sans-serif';
  ctx.fillText(`${input.fileName}    ${stamp}`, W - 32, 44);

  // 3. Left & Center Side-by-Side Comparison Specimens
  const colY = headerH + 56;
  const colH = H - headerH - footerH - 86;
  const colW = 492;
  const leftColX = 44;
  const centerColX = 568;

  ctx.textAlign = "left";
  ctx.fillStyle = pal.textSecondary;
  ctx.font = '600 14px "Plus Jakarta Sans", system-ui, -apple-system, sans-serif';
  ctx.fillText("Original", leftColX + 8, headerH + 38);
  ctx.fillText(
    `${t.lenses[input.activeLens].label} X-Ray  ${input.gain}×`,
    centerColX + 8,
    headerH + 38
  );

  const origRect = drawSpecimenPanel(
    ctx,
    input.originalCanvas,
    leftColX,
    colY,
    colW,
    colH,
    pal
  );

  const xrayRect = drawSpecimenPanel(
    ctx,
    input.forensicCanvas,
    centerColX,
    colY,
    colW,
    colH,
    pal
  );

  // Draw crisp anomaly target boxes + numbered pins on both views
  input.hotspots.forEach((pin, idx) => {
    const color = pin.severity === "high" ? pal.alertColor : pal.radarGreen;

    for (const rect of [origRect, xrayRect]) {
      const bx = rect.x + pin.x * rect.w;
      const by = rect.y + pin.y * rect.h;
      const bw = pin.w * rect.w;
      const bh = pin.h * rect.h;

      ctx.strokeStyle = color;
      ctx.lineWidth = 2.2;
      roundRectPath(ctx, bx, by, bw, bh, 5);
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(bx, by, 12, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();
      ctx.fillStyle = "#FFFFFF";
      ctx.font = '700 12px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.textAlign = "center";
      ctx.fillText(String(idx + 1), bx, by + 4.5);
    }
  });

  // 4. Right Editorial Report Panel (mirrors approved EvidenceDrawer)
  ctx.fillStyle = pal.panelBg;
  ctx.fillRect(rightPanelX, headerH + 1, W - rightPanelX, H - headerH - footerH - 1);

  ctx.strokeStyle = pal.hairline;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(rightPanelX + 0.5, headerH);
  ctx.lineTo(rightPanelX + 0.5, H - footerH);
  ctx.stroke();

  const rx = rightPanelX + 28;
  const rw = W - rightPanelX - 56;

  // 4a. Semantic Frosted Glass Verdict Card (Red = Manipulated, Green = Authentic)
  const cardX = rightPanelX + 22;
  const cardY = headerH + 22;
  const cardW = W - rightPanelX - 44;
  const cardH = 104;

  const vGrad = ctx.createLinearGradient(cardX, cardY, cardX + cardW, cardY + cardH);
  if (isManipulated) {
    vGrad.addColorStop(0, pal.alertGradStart);
    vGrad.addColorStop(0.5, pal.alertGradMid);
    vGrad.addColorStop(1, pal.alertGradEnd);
  } else {
    vGrad.addColorStop(0, pal.cleanGradStart);
    vGrad.addColorStop(0.5, pal.cleanGradMid);
    vGrad.addColorStop(1, pal.cleanGradEnd);
  }

  roundRectPath(ctx, cardX, cardY, cardW, cardH, 16);
  ctx.fillStyle = vGrad;
  ctx.fill();
  ctx.strokeStyle = isManipulated ? pal.alertBorder : pal.cleanBorder;
  ctx.lineWidth = 1.4;
  ctx.stroke();

  // Top glass specular rim highlight
  ctx.beginPath();
  ctx.moveTo(cardX + 18, cardY + 1.5);
  ctx.lineTo(cardX + cardW - 18, cardY + 1.5);
  ctx.strokeStyle = pal.specular;
  ctx.lineWidth = 1.2;
  ctx.stroke();

  // Rounded status emblem inside verdict card
  const badgeX = cardX + 18;
  const badgeY = cardY + 24;
  const badgeSize = 44;
  roundRectPath(ctx, badgeX, badgeY, badgeSize, badgeSize, 12);
  ctx.fillStyle = isManipulated
    ? "rgba(244, 63, 94, 0.18)"
    : "rgba(93, 214, 44, 0.18)";
  ctx.fill();
  ctx.strokeStyle = isManipulated
    ? "rgba(244, 63, 94, 0.48)"
    : "rgba(93, 214, 44, 0.48)";
  ctx.lineWidth = 1.2;
  ctx.stroke();

  // Draw crisp warning triangle or checkmark vector inside badge
  const bcx = badgeX + badgeSize / 2;
  const bcy = badgeY + badgeSize / 2;
  ctx.strokeStyle = isManipulated ? pal.alertColor : pal.cleanColor;
  ctx.lineWidth = 2.4;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  if (isManipulated) {
    ctx.beginPath();
    ctx.moveTo(bcx, bcy - 9);
    ctx.lineTo(bcx + 10, bcy + 8);
    ctx.lineTo(bcx - 10, bcy + 8);
    ctx.closePath();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(bcx, bcy - 3);
    ctx.lineTo(bcx, bcy + 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(bcx, bcy + 5.2, 1.1, 0, Math.PI * 2);
    ctx.fillStyle = pal.alertColor;
    ctx.fill();
  } else {
    ctx.beginPath();
    ctx.moveTo(bcx - 8, bcy);
    ctx.lineTo(bcx - 2, bcy + 6);
    ctx.lineTo(bcx + 9, bcy - 6);
    ctx.stroke();
  }

  // Verdict title + clean spaced file specs (zero middots)
  ctx.textAlign = "left";
  ctx.fillStyle = pal.textPrimary;
  ctx.font = '700 20px "Space Grotesk", system-ui, -apple-system, sans-serif';
  ctx.fillText(input.verdictTitle, badgeX + badgeSize + 16, cardY + 46);

  const dims =
    input.metadata?.binary.width && input.metadata?.binary.height
      ? `${input.metadata.binary.width}×${input.metadata.binary.height}`
      : "";
  const fmt = input.metadata?.binary.format ?? "";
  ctx.fillStyle = pal.textSecondary;
  ctx.font = '500 13.5px "Plus Jakarta Sans", system-ui, -apple-system, sans-serif';
  ctx.fillText(
    [input.fileName, fmt, dims].filter(Boolean).join("   "),
    badgeX + badgeSize + 16,
    cardY + 74
  );

  // 4b. Structured 4-Section Report Body
  let curY = cardY + cardH + 34;

  const drawDivider = () => {
    ctx.strokeStyle = pal.hairline;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(rx, curY);
    ctx.lineTo(rx + rw, curY);
    ctx.stroke();
    curY += 28;
  };

  // Section 1: Pixel Hotspots & Synthetic Surface
  const hasHotspots = input.hotspots.length > 0;
  const hasSyntheticUi = Boolean(input.syntheticUi?.flagged);
  const hasPixelAlert = hasHotspots || hasSyntheticUi;
  drawFeatureHeader(
    ctx,
    rx,
    curY,
    rw,
    t.sections.hotspots,
    hasHotspots
      ? t.hotspotsFound(input.hotspots.length)
      : hasSyntheticUi
        ? input.syntheticUi?.detectionMode === "dc-mottling"
          ? "Synthetic surface"
          : "Synthetic grain"
        : input.locale === "fil"
          ? "Malinis"
          : "Clean",
    hasPixelAlert ? pal.alertColor : pal.cleanColor,
    pal
  );
  curY += 28;

  if (hasPixelAlert) {
    for (let i = 0; i < Math.min(3, input.hotspots.length); i++) {
      const pin = input.hotspots[i];
      const pinColor = pin.severity === "high" ? pal.alertColor : pal.radarGreen;

      ctx.beginPath();
      ctx.arc(rx + 21, curY - 5, 9, 0, Math.PI * 2);
      ctx.fillStyle = pinColor;
      ctx.fill();
      ctx.fillStyle = "#FFFFFF";
      ctx.font = '700 11px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.textAlign = "center";
      ctx.fillText(String(i + 1), rx + 21, curY - 1);

      ctx.textAlign = "left";
      ctx.fillStyle = pal.textPrimary;
      ctx.font = '500 14.5px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.fillText(pin.label ?? `${t.lenses[pin.lens].label} anomaly`, rx + 39, curY);

      ctx.textAlign = "right";
      ctx.fillStyle = pal.textSecondary;
      ctx.font = '500 13.5px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.fillText(`z = ${pin.zScore.toFixed(1)}`, rx + rw, curY);
      curY += 26;
    }
    if (hasSyntheticUi && input.syntheticUi) {
      ctx.textAlign = "left";
      ctx.fillStyle = pal.textPrimary;
      ctx.font = '500 14px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.fillText(
        input.syntheticUi.detectionMode === "dc-mottling"
          ? t.syntheticUiMottleFlag(
              Math.round(input.syntheticUi.mottledBlockRatio * 100)
            )
          : t.syntheticUiFlag(
              Math.round(input.syntheticUi.noisyBlockRatio * 100)
            ),
        rx + 13,
        curY
      );
      curY += 24;
    }
    curY += 6;
  } else {
    ctx.textAlign = "left";
    ctx.fillStyle = pal.textSecondary;
    ctx.font = '400 14px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(t.hotspotsEmpty, rx + 13, curY);
    curY += 28;
  }

  drawDivider();

  // Section 2: Binary & Metadata
  const aiProv = input.metadata?.aiProvenance ?? null;
  const isAiFlagged =
    aiProv?.origin === "ai-generated" || aiProv?.origin === "ai-edited";
  const hasMetaAlert = Boolean(input.metadata?.hasSuspiciousSignal);
  const nonEditorAlert = input.metadata?.findings.find(
    (f) =>
      (f.severity === "high" || f.severity === "medium") &&
      f.code !== "AI_GENERATED_PROVENANCE" &&
      f.code !== "AI_EDITED_PROVENANCE" &&
      f.code !== "EDITOR_SIGNATURE"
  );
  drawFeatureHeader(
    ctx,
    rx,
    curY,
    rw,
    t.sections.metadata,
    isAiFlagged
      ? aiProv?.origin === "ai-edited"
        ? input.locale === "fil"
          ? "AI edit"
          : "AI edited"
        : input.locale === "fil"
          ? "Gawang AI"
          : "AI generated"
      : hasMetaAlert
        ? (input.metadata?.binary.editorHits[0]?.editor ??
          (nonEditorAlert?.code === "SYNTHETIC_EXPORT_DPI"
            ? "Export header"
            : "Flagged"))
        : input.locale === "fil"
          ? "Malinis"
          : "Clean",
    hasMetaAlert ? pal.alertColor : pal.cleanColor,
    pal
  );
  curY += 26;

  ctx.textAlign = "left";
  let drewMetaFinding = false;
  if (isAiFlagged && aiProv) {
    ctx.fillStyle = pal.alertColor;
    ctx.font = '600 14px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(
      aiProv.origin === "ai-edited"
        ? t.metadataAiEdited(aiProv.generator, aiProv.source)
        : t.metadataAiGenerated(aiProv.generator, aiProv.source),
      rx + 13,
      curY
    );
    curY += 22;
    drewMetaFinding = true;
  }
  if (input.metadata && input.metadata.binary.editorHits.length > 0) {
    const hit = input.metadata.binary.editorHits[0];
    ctx.fillStyle = pal.textPrimary;
    ctx.font = '500 14px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(t.metadataEditorHit(hit.editor, hit.source), rx + 13, curY);
    curY += 22;
    drewMetaFinding = true;
  }
  if (nonEditorAlert) {
    ctx.fillStyle = pal.textPrimary;
    ctx.font = '500 13.5px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(nonEditorAlert.detail, rx + 13, curY);
    curY += 22;
    drewMetaFinding = true;
  }
  if (!drewMetaFinding) {
    ctx.fillStyle = pal.textSecondary;
    ctx.font = '400 14px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(t.metadataClean, rx + 13, curY);
    curY += 23;
  }

  if (input.metadata) {
    const metaSpecs = [
      input.metadata.binary.jpegEstimatedQuality !== null
        ? `Quality ~Q${input.metadata.binary.jpegEstimatedQuality}`
        : null,
      `${(input.metadata.binary.fileSize / 1024).toFixed(1)} KB`,
      `${input.metadata.binary.segments.length} binary segments`,
    ]
      .filter(Boolean)
      .join("    ");
    ctx.fillStyle = pal.textMuted;
    ctx.font = '400 13px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(metaSpecs, rx + 13, curY);
    curY += 24;
  }

  drawDivider();

  // Section 3: Receipt Math
  const isReceipt = Boolean(input.receipt?.isReceipt);
  const hasMathMismatch = Boolean(
    input.receipt?.findings.some((f) => f.code === "AMOUNT_TOTAL_MISMATCH")
  );
  const hasReceiptAlert = (input.receipt?.findings.length ?? 0) > 0;
  drawFeatureHeader(
    ctx,
    rx,
    curY,
    rw,
    t.sections.receipt,
    isReceipt
      ? hasMathMismatch
        ? input.locale === "fil"
          ? "Hindi tugma"
          : "Mismatch"
        : hasReceiptAlert
          ? input.locale === "fil"
            ? "May puna"
            : "Flagged"
          : input.locale === "fil"
            ? "Tugma"
            : "Verified"
      : "—",
    isReceipt
      ? hasReceiptAlert
        ? pal.alertColor
        : pal.cleanColor
      : pal.textMuted,
    pal
  );
  curY += 18;

  if (input.receipt && input.receipt.isReceipt) {
    const ledgerX = rx + 13;
    const ledgerW = rw - 13;
    const ledgerRows: [string, string, string, boolean][] = [
      ["Amount", formatPeso(input.receipt.amount), pal.textPrimary, true],
      ["Fee", formatPeso(input.receipt.fee ?? 0), pal.textSecondary, false],
      [
        "Total",
        formatPeso(input.receipt.total),
        hasMathMismatch ? pal.alertColor : pal.textPrimary,
        true,
      ],
    ];
    if (input.receipt.refNo) {
      ledgerRows.push(["Ref No.", input.receipt.refNo, pal.textSecondary, false]);
    }
    const ledgerH = ledgerRows.length * 28 + 18;

    roundRectPath(ctx, ledgerX, curY, ledgerW, ledgerH, 10);
    ctx.fillStyle = pal.ledgerBg;
    ctx.fill();

    let rowY = curY + 25;
    for (const [label, val, valColor, bold] of ledgerRows) {
      ctx.textAlign = "left";
      ctx.fillStyle = pal.textSecondary;
      ctx.font = '400 14px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.fillText(label, ledgerX + 14, rowY);

      ctx.textAlign = "right";
      ctx.fillStyle = valColor;
      ctx.font = `${bold ? "700" : "500"} 14.5px "Plus Jakarta Sans", system-ui, sans-serif`;
      ctx.fillText(val, ledgerX + ledgerW - 14, rowY);
      rowY += 28;
    }

    curY += ledgerH + 18;

    const extraReceiptFindings = input.receipt.findings.filter(
      (f) => f.code !== "AMOUNT_TOTAL_MISMATCH"
    );
    for (const finding of extraReceiptFindings.slice(0, 2)) {
      ctx.textAlign = "left";
      ctx.fillStyle = pal.alertColor;
      ctx.font = '500 13px "Plus Jakarta Sans", system-ui, sans-serif';
      const label =
        finding.code === "INVALID_REF_FORMAT"
          ? finding.id === "receipt-ref-placeholder"
            ? finding.detail
            : t.receiptBadRef(input.receipt.refNo ?? "")
          : finding.code === "NON_MOBILE_CHROME_ASPECT"
            ? finding.detail
            : t.receiptBadDate(input.receipt.dateText ?? "");
      ctx.fillText(label, rx + 13, curY);
      curY += 20;
    }
    curY += 4;
  } else {
    curY += 10;
    ctx.textAlign = "left";
    ctx.fillStyle = pal.textSecondary;
    ctx.font = '400 14px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(t.receiptNotDetected, rx + 13, curY);
    curY += 28;
  }

  drawDivider();

  // Section 4: Typography Baseline
  const hasBaseAlert = (input.baseline?.anomalies.length ?? 0) > 0;
  const topDrift = input.baseline?.anomalies[0];
  drawFeatureHeader(
    ctx,
    rx,
    curY,
    rw,
    t.sections.baseline,
    hasBaseAlert && topDrift
      ? `${topDrift.driftPx > 0 ? "+" : ""}${topDrift.driftPx.toFixed(1)}px`
      : input.locale === "fil"
        ? "Pantay"
        : "Aligned",
    hasBaseAlert ? pal.alertColor : pal.cleanColor,
    pal
  );
  curY += 26;

  ctx.textAlign = "left";
  if (hasBaseAlert && topDrift) {
    ctx.fillStyle = pal.textPrimary;
    ctx.font = '500 14.5px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(
      t.baselineDrift(topDrift.driftPx, topDrift.tokenText),
      rx + 13,
      curY
    );
  } else {
    ctx.fillStyle = pal.textSecondary;
    ctx.font = '400 14px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(t.baselineClean, rx + 13, curY);
  }

  // Honest caveat footnote above footer
  ctx.textAlign = "left";
  ctx.fillStyle = pal.textMuted;
  ctx.font = '400 12.5px "Plus Jakarta Sans", system-ui, sans-serif';
  const noteLines = wrapLines(ctx, t.verdict.honestFootnote, rw);
  let noteY = H - footerH - 18 - (noteLines.length - 1) * 18;
  for (const line of noteLines) {
    ctx.fillText(line, rx, noteY);
    noteY += 18;
  }

  // 5. Bottom Footer Bar
  ctx.fillStyle = pal.chromeBg;
  ctx.fillRect(0, H - footerH, W, footerH);
  ctx.strokeStyle = pal.hairline;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0, H - footerH + 0.5);
  ctx.lineTo(W, H - footerH + 0.5);
  ctx.stroke();

  ctx.textAlign = "left";
  ctx.fillStyle = pal.textSecondary;
  ctx.font = '500 13px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(t.proofFooter, 32, H - 22);

  ctx.textAlign = "right";
  ctx.fillStyle = pal.radarGreen;
  ctx.font = '600 13px "Space Grotesk", system-ui, sans-serif';
  ctx.fillText("100% browser-local verification", W - 32, H - 22);

  return canvas;
}

/**
 * Generates and downloads the redesigned Proof Card PNG.
 */
export function exportProofCardPng(input: ProofCardInput): void {
  const canvas = renderProofCardCanvas(input);
  canvas.toBlob((blob) => {
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    const slug = input.fileName
      .replace(/\.[^.]+$/, "")
      .replace(/[^a-z0-9-_]+/gi, "-");
    a.href = url;
    a.download = `sipat-proof-${slug || "report"}.png`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }, "image/png");
}
