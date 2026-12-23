import {
  injectJpegC2paApp11,
  injectJpegComment,
  injectPngTextChunk,
} from "./binaryInject";

export type ForgeStyle = "jpeg-splice" | "png-coverup" | "ai-synthetic";

export interface ForgeReceiptOptions {
  forgedAmount: number;
  originalAmount: number;
  style: ForgeStyle;
  recipient?: string;
  refNo?: string;
  dateLabel?: string;
}

export interface GeneratedSampleFile {
  id: string;
  fileName: string;
  mimeType: "image/jpeg" | "image/png";
  buffer: ArrayBuffer;
}

function formatPeso(amount: number): string {
  return amount.toLocaleString("en-PH", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function canvasToBytes(
  canvas: HTMLCanvasElement,
  mimeType: "image/jpeg" | "image/png",
  quality?: number
): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      async (blob) => {
        if (!blob) {
          reject(new Error("Canvas toBlob failed"));
          return;
        }
        const ab = await blob.arrayBuffer();
        resolve(new Uint8Array(ab));
      },
      mimeType,
      quality
    );
  });
}

function bytesToImage(
  bytes: Uint8Array,
  mimeType: string
): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    const blob = new Blob([copy], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = (err) => {
      URL.revokeObjectURL(url);
      reject(err);
    };
    img.src = url;
  });
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

/**
 * Draws a crisp, realistic Philippine mobile e-wallet transfer receipt using
 * fictional data only (zero real personal information).
 */
function drawBaseReceipt(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  opts: {
    amount: number;
    total: number;
    recipient: string;
    refNo: string;
    dateLabel: string;
  }
) {
  // Pure uniform white phone screenshot surface
  ctx.fillStyle = "#FFFFFF";
  ctx.fillRect(0, 0, width, height);

  // Subtle mobile top accent strip
  ctx.fillStyle = "#007DFE";
  ctx.fillRect(0, 0, width, 118);

  // Header brand + Express Send label
  ctx.fillStyle = "#FFFFFF";
  ctx.font = "700 26px system-ui, -apple-system, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText("GCash", width / 2, 54);

  ctx.fillStyle = "rgba(255, 255, 255, 0.88)";
  ctx.font = "500 15px system-ui, -apple-system, sans-serif";
  ctx.fillText("Express Send Receipt", width / 2, 82);

  // Checkmark badge overlapping header
  ctx.beginPath();
  ctx.arc(width / 2, 118, 28, 0, Math.PI * 2);
  ctx.fillStyle = "#FFFFFF";
  ctx.fill();
  ctx.beginPath();
  ctx.arc(width / 2, 118, 22, 0, Math.PI * 2);
  ctx.fillStyle = "#007DFE";
  ctx.fill();
  ctx.strokeStyle = "#FFFFFF";
  ctx.lineWidth = 3.5;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.beginPath();
  ctx.moveTo(width / 2 - 9, 118);
  ctx.lineTo(width / 2 - 2, 125);
  ctx.lineTo(width / 2 + 10, 111);
  ctx.stroke();

  // Recipient block
  ctx.textAlign = "center";
  ctx.fillStyle = "#111827";
  ctx.font = "700 22px system-ui, -apple-system, sans-serif";
  ctx.fillText(opts.recipient, width / 2, 184);

  ctx.fillStyle = "#6B7280";
  ctx.font = "500 16px system-ui, -apple-system, sans-serif";
  ctx.fillText("0917 842 4821", width / 2, 210);

  ctx.fillStyle = "#9CA3AF";
  ctx.font = "500 14px system-ui, -apple-system, sans-serif";
  ctx.fillText("Sent via GCash", width / 2, 236);

  // Divider
  ctx.strokeStyle = "#E5E7EB";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(42, 264);
  ctx.lineTo(width - 42, 264);
  ctx.stroke();

  // Hero Amount block
  ctx.fillStyle = "#6B7280";
  ctx.font = "500 15px system-ui, -apple-system, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText("Amount", width / 2, 300);

  ctx.fillStyle = "#0F172A";
  ctx.font = "700 42px system-ui, -apple-system, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText(`PHP ${formatPeso(opts.amount)}`, width / 2, 356);

  // Subtle divider
  ctx.strokeStyle = "#E5E7EB";
  ctx.beginPath();
  ctx.moveTo(42, 396);
  ctx.lineTo(width - 42, 396);
  ctx.stroke();

  // Key-value receipt rows
  const rows: [string, string, boolean][] = [
    ["Convenience Fee", "PHP 0.00", false],
    ["Total Amount Sent", `PHP ${formatPeso(opts.total)}`, true],
    ["Ref No.", opts.refNo, false],
    ["Date", opts.dateLabel, false],
  ];

  let y = 446;
  for (const [label, value, bold] of rows) {
    ctx.textAlign = "left";
    ctx.fillStyle = bold ? "#111827" : "#6B7280";
    ctx.font = bold
      ? "700 17px system-ui, -apple-system, sans-serif"
      : "500 16px system-ui, -apple-system, sans-serif";
    ctx.fillText(label, 44, y);

    ctx.textAlign = "right";
    ctx.fillStyle = bold ? "#0F172A" : "#1F2937";
    ctx.font = bold
      ? "700 18px system-ui, -apple-system, sans-serif"
      : "600 16px system-ui, -apple-system, sans-serif";
    ctx.fillText(value, width - 44, y);

    y += 52;
    if (bold) {
      ctx.strokeStyle = "#E5E7EB";
      ctx.beginPath();
      ctx.moveTo(42, y - 24);
      ctx.lineTo(width - 42, y - 24);
      ctx.stroke();
      y += 10;
    }
  }

  // Footer info strip (clearly visible light gray UI card)
  drawRoundedRect(ctx, 42, 696, width - 84, 72, 12);
  ctx.fillStyle = "#EAEFF5";
  ctx.fill();

  ctx.textAlign = "center";
  ctx.fillStyle = "#4B5563";
  ctx.font = "500 14px system-ui, -apple-system, sans-serif";
  ctx.fillText("Synthetic test fixture · Fictional account", width / 2, 728);
  ctx.fillStyle = "#6B7280";
  ctx.font = "400 13px system-ui, -apple-system, sans-serif";
  ctx.fillText("Verify transfers inside your official wallet app", width / 2, 750);
}

/**
 * Generates an authentic, untouched single-pass control receipt.
 */
export async function generateAuthenticReceipt(): Promise<GeneratedSampleFile> {
  const width = 540;
  const height = 820;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d")!;

  drawBaseReceipt(ctx, width, height, {
    amount: 1500,
    total: 1500,
    recipient: "JUAN D. CRUZ",
    refNo: "4018 729 551042",
    dateLabel: "Dec 14, 2026 2:18 PM",
  });

  const bytes = await canvasToBytes(canvas, "image/jpeg", 0.9);
  return {
    id: "authentic-gcash",
    fileName: "gcash-authentic-1500.jpg",
    mimeType: "image/jpeg",
    buffer: bytes.buffer.slice(
      bytes.byteOffset,
      bytes.byteOffset + bytes.byteLength
    ) as ArrayBuffer,
  };
}

/**
 * Generates a genuinely tampered PH e-wallet receipt using real multi-pass
 * editing artifacts (off-white paint-over rectangle, +3.5px vertical baseline
 * drift on leading forged digits, re-compression ELA divergence, and a real
 * injected editor metadata chunk).
 */
export async function forgeTamperedReceipt(
  options: ForgeReceiptOptions
): Promise<GeneratedSampleFile> {
  const width = 540;
  const height = 820;
  const recipient = options.recipient ?? "JUAN D. CRUZ";
  const refNo = options.refNo ?? "4018 729 551042";
  const dateLabel = options.dateLabel ?? "Dec 14, 2026 2:18 PM";

  if (options.style === "ai-synthetic") {
    // Full single-pass AI-generated receipt: perfect math (Amount === Total),
    // zero cover-up boxes, zero multi-pass ELA, but subtle neural VAE micro-chroma
    // grain across the flat white card + spec-compliant JPEG APP11 C2PA manifest.
    const aiCanvas = document.createElement("canvas");
    aiCanvas.width = width;
    aiCanvas.height = height;
    const aiCtx = aiCanvas.getContext("2d", { willReadFrequently: true })!;
    drawBaseReceipt(aiCtx, width, height, {
      amount: options.forgedAmount,
      total: options.forgedAmount,
      recipient,
      refNo,
      dateLabel,
    });

    // Inject subtle, visually invisible neural VAE latent-upsampling grain
    // (2x2 correlated micro-chroma blotch + 1x1 luminance jitter that survives JPEG 4:2:0)
    const imgData = aiCtx.getImageData(0, 0, width, height);
    const data = imgData.data;
    for (let y = 0; y < height; y++) {
      const cy = y >> 1;
      for (let x = 0; x < width; x++) {
        const i = y * width + x;
        const p = i * 4;
        if (data[p] >= 244 && data[p + 1] >= 244 && data[p + 2] >= 244) {
          const cell = cy * ((width >> 1) + 1) + (x >> 1);
          const lumJitter = (((i * 2654435761) >>> 24) % 5) - 2; // -2..+2
          const cR = (((cell * 2246822519) >>> 24) % 5) - 2; // 2x2 chroma R
          const cG = ((((cell + 19) * 3266489917) >>> 24) % 5) - 2; // 2x2 chroma G
          const cB = ((((cell + 53) * 668265263) >>> 24) % 5) - 2; // 2x2 chroma B
          const base = 251 + lumJitter;
          data[p] = Math.max(243, Math.min(255, base + cR));
          data[p + 1] = Math.max(243, Math.min(255, base + cG));
          data[p + 2] = Math.max(243, Math.min(255, base + cB));
        }
      }
    }
    aiCtx.putImageData(imgData, 0, 0);

    const rawAiJpeg = await canvasToBytes(aiCanvas, "image/jpeg", 0.95);
    const taggedAiJpeg = injectJpegC2paApp11(rawAiJpeg, {
      generator: "OpenAI / ChatGPT GPT-Image",
      digitalSourceType: "trainedAlgorithmicMedia",
      action: "c2pa.created",
    });
    return {
      id: `forged-ai-${options.forgedAmount}`,
      fileName: `gcash-ai-${Math.round(options.forgedAmount)}.jpg`,
      mimeType: "image/jpeg",
      buffer: taggedAiJpeg.buffer.slice(
        taggedAiJpeg.byteOffset,
        taggedAiJpeg.byteOffset + taggedAiJpeg.byteLength
      ) as ArrayBuffer,
    };
  }

  // Step 1: Render original untouched receipt
  const baseCanvas = document.createElement("canvas");
  baseCanvas.width = width;
  baseCanvas.height = height;
  const baseCtx = baseCanvas.getContext("2d")!;

  drawBaseReceipt(baseCtx, width, height, {
    amount: options.originalAmount,
    total: options.originalAmount,
    recipient,
    refNo,
    dateLabel,
  });

  // Step 2: Simulate real Messenger/phone JPEG save on the original receipt before editing
  const firstPassJpeg = await canvasToBytes(baseCanvas, "image/jpeg", 0.72);
  const decodedFirstPass = await bytesToImage(firstPassJpeg, "image/jpeg");

  // Step 3: Scammer opens screenshot in an editor, paints a near-white cover-up box,
  // and types the forged amount with a realistic human-aligned +3.5px vertical slip
  const editCanvas = document.createElement("canvas");
  editCanvas.width = width;
  editCanvas.height = height;
  const ctx = editCanvas.getContext("2d")!;
  ctx.drawImage(decodedFirstPass, 0, 0);

  // Subtle off-white cover-up patch over old hero amount (#F8F9FC on #FFFFFF — virtually invisible!)
  const patchX = 76;
  const patchY = 310;
  const patchW = width - 152;
  const patchH = 68;
  ctx.fillStyle = "#F8F9FC";
  ctx.fillRect(patchX, patchY, patchW, patchH);

  // Draw forged amount split so leading digits sit +3.5px below sibling baseline
  const formatted = formatPeso(options.forgedAmount);
  const splitIdx = Math.min(2, Math.max(1, formatted.indexOf(",") > 0 ? formatted.indexOf(",") : 2));
  const prefix = "PHP ";
  const leadDigits = formatted.slice(0, splitIdx);
  const tailDigits = formatted.slice(splitIdx);

  ctx.font = "700 42px system-ui, -apple-system, sans-serif";
  ctx.textAlign = "left";
  const wPrefix = ctx.measureText(prefix).width;
  const wLead = ctx.measureText(leadDigits).width;
  const wTail = ctx.measureText(tailDigits).width;
  const totalW = wPrefix + wLead + wTail;
  const startX = (width - totalW) / 2;
  const baseY = 356;

  ctx.fillStyle = "#0F172A";
  ctx.fillText(prefix, startX, baseY);

  // Spliced digits: subtly darker blue-black tint + 3.8px baseline drop
  ctx.fillStyle = "#141D33";
  ctx.fillText(leadDigits, startX + wPrefix, baseY + 3.8);

  ctx.fillStyle = "#0F172A";
  ctx.fillText(tailDigits, startX + wPrefix + wLead, baseY);

  // Step 4: Export using selected tamper format and inject real editor metadata
  if (options.style === "png-coverup") {
    const rawPng = await canvasToBytes(editCanvas, "image/png");
    const taggedPng = injectPngTextChunk(
      rawPng,
      "Software",
      "Photopea Web Editor 5.6"
    );
    return {
      id: `forged-png-${options.forgedAmount}`,
      fileName: `gcash-forged-${Math.round(options.forgedAmount)}.png`,
      mimeType: "image/png",
      buffer: taggedPng.buffer.slice(
        taggedPng.byteOffset,
        taggedPng.byteOffset + taggedPng.byteLength
      ) as ArrayBuffer,
    };
  }

  // Default: JPEG high-quality re-save over Q=72 base -> real ELA divergence
  const rawJpeg = await canvasToBytes(editCanvas, "image/jpeg", 0.97);
  const taggedJpeg = injectJpegComment(
    rawJpeg,
    "Exported with Canva 2.4  Quick Edit"
  );
  return {
    id: `forged-jpg-${options.forgedAmount}`,
    fileName: `gcash-forged-${Math.round(options.forgedAmount)}.jpg`,
    mimeType: "image/jpeg",
    buffer: taggedJpeg.buffer.slice(
      taggedJpeg.byteOffset,
      taggedJpeg.byteOffset + taggedJpeg.byteLength
    ) as ArrayBuffer,
  };
}

/**
 * Generates a realistic single-pass AI-generated GCash receipt sample (matching
 * math, zero cover-up patches) carrying C2PA APP11 provenance + subtle VAE grain.
 */
export async function generateAiGeneratedReceipt(): Promise<GeneratedSampleFile> {
  const sample = await forgeTamperedReceipt({
    forgedAmount: 12500,
    originalAmount: 12500,
    style: "ai-synthetic",
    recipient: "MARIA S. REYES",
    refNo: "6028 491 774203",
    dateLabel: "Dec 18, 2026 4:42 PM",
  });
  return {
    ...sample,
    id: "ai-gcash",
    fileName: "gcash-ai-generated.jpg",
  };
}

/**
 * Generates a realistic doctored viral social-media news headline card to
 * prove Sipat's pixel and metadata lenses work on non-receipt screenshots too.
 */
export async function generateDoctoredNewsCard(): Promise<GeneratedSampleFile> {
  const width = 720;
  const height = 720;
  const baseCanvas = document.createElement("canvas");
  baseCanvas.width = width;
  baseCanvas.height = height;
  const bCtx = baseCanvas.getContext("2d")!;

  // Editorial navy backdrop
  const grad = bCtx.createLinearGradient(0, 0, 0, height);
  grad.addColorStop(0, "#101828");
  grad.addColorStop(1, "#1D2939");
  bCtx.fillStyle = grad;
  bCtx.fillRect(0, 0, width, height);

  // Subtle geometric newsroom backdrop bars
  bCtx.fillStyle = "rgba(255,255,255,0.03)";
  for (let i = 0; i < 6; i++) {
    bCtx.fillRect(40 + i * 115, 110, 64, 210);
  }

  // Masthead bar
  bCtx.fillStyle = "#B91C1C";
  bCtx.fillRect(48, 52, 168, 34);
  bCtx.fillStyle = "#FFFFFF";
  bCtx.font = "700 15px system-ui, -apple-system, sans-serif";
  bCtx.textAlign = "left";
  bCtx.fillText("METRO DISPATCH", 62, 74);

  bCtx.fillStyle = "#94A3B8";
  bCtx.font = "500 14px system-ui, -apple-system, sans-serif";
  bCtx.textAlign = "right";
  bCtx.fillText("DEC 14, 2026 · MANILA", width - 48, 74);

  // White editorial quote card
  drawRoundedRect(bCtx, 48, 124, width - 96, 480, 14);
  bCtx.fillStyle = "#FFFFFF";
  bCtx.fill();

  bCtx.fillStyle = "#B91C1C";
  bCtx.font = "700 14px system-ui, -apple-system, sans-serif";
  bCtx.textAlign = "left";
  bCtx.fillText("PUBLIC ADVISORY", 86, 178);

  bCtx.fillStyle = "#0F172A";
  bCtx.font = "800 36px system-ui, -apple-system, sans-serif";
  bCtx.fillText("SIM registration deadline", 86, 240);
  bCtx.fillText("clarified by telecom panel", 86, 290);
  bCtx.fillText("ahead of holiday travel", 86, 340);

  bCtx.fillStyle = "#475569";
  bCtx.font = "400 20px system-ui, -apple-system, sans-serif";
  bCtx.fillText(
    "Officials reminded subscribers to verify announcements",
    86,
    430
  );
  bCtx.fillText(
    "only through official carrier portals and advisories.",
    86,
    462
  );

  bCtx.fillStyle = "#94A3B8";
  bCtx.font = "500 14px system-ui, -apple-system, sans-serif";
  bCtx.fillText("metrodispatch.example · Verified Desk", 86, 558);

  // Compress original card heavily as JPEG Q=68 (typical Facebook download)
  const firstPass = await canvasToBytes(baseCanvas, "image/jpeg", 0.68);
  const img = await bytesToImage(firstPass, "image/jpeg");

  // Tamper: paint slightly off-white box over headline and paste sensational claim
  const editCanvas = document.createElement("canvas");
  editCanvas.width = width;
  editCanvas.height = height;
  const ctx = editCanvas.getContext("2d")!;
  ctx.drawImage(img, 0, 0);

  ctx.fillStyle = "#F7F9FC";
  ctx.fillRect(78, 198, 560, 174);

  ctx.fillStyle = "#111827";
  ctx.font = "800 35px system-ui, -apple-system, sans-serif";
  ctx.textAlign = "left";
  ctx.fillText("ALL SIM USERS TO GET", 86, 244);
  ctx.fillStyle = "#991B1B";
  ctx.fillText("PHP 50,000 CASH AID", 86, 294);
  ctx.fillStyle = "#111827";
  ctx.fillText("VIA LINK TOMORROW", 86, 344);

  const reSaved = await canvasToBytes(editCanvas, "image/jpeg", 0.97);
  const tagged = injectJpegComment(reSaved, "Photopea 5.6 · Exported JPEG");

  return {
    id: "doctored-news",
    fileName: "viral-news-card-edited.jpg",
    mimeType: "image/jpeg",
    buffer: tagged.buffer.slice(
      tagged.byteOffset,
      tagged.byteOffset + tagged.byteLength
    ) as ArrayBuffer,
  };
}
