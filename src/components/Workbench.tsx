"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { loadDemoCase, type DemoCaseId } from "@/lib/demo/fixtures";
import {
  forgeTamperedReceipt,
  type ForgeReceiptOptions,
} from "@/lib/demo/forgeReceipt";
import type { ProofCardInput } from "@/lib/export/proofCard";
import type {
  ForensicsWorkerRequest,
  ForensicsWorkerResponse,
  HotspotPin,
  LensId,
  SyntheticUiReport,
  ViewMode,
} from "@/lib/forensics/types";
import { MESSAGES, type Locale } from "@/lib/i18n/messages";
import { inspectImageMetadata, type MetadataReport } from "@/lib/metadata";
import { auditTypographyBaselines } from "@/lib/receipt/baselineAudit";
import { runLocalOcr } from "@/lib/receipt/ocrClient";
import { auditReceiptText } from "@/lib/receipt/receiptValidator";
import type {
  BaselineAuditResult,
  ReceiptAuditResult,
} from "@/lib/receipt/types";
import { DemoSamplesRail } from "./DemoSamplesRail";
import { EvidenceDrawer } from "./EvidenceDrawer";
import { ForensicStage, type StagePin } from "./ForensicStage";
import { LensDock } from "./LensDock";
import { LiveForgeModal } from "./LiveForgeModal";
import { ProofPreviewModal } from "./ProofPreviewModal";
import { TopBar, type ThemeMode } from "./TopBar";

const MAX_ANALYSIS_DIM = 3840;

function decodeBlobToCanvas(blob: Blob): Promise<HTMLCanvasElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      const scale = Math.min(
        1,
        MAX_ANALYSIS_DIM / Math.max(img.naturalWidth, img.naturalHeight)
      );
      const w = Math.max(1, Math.round(img.naturalWidth * scale));
      const h = Math.max(1, Math.round(img.naturalHeight * scale));
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      if (!ctx) {
        reject(new Error("Canvas 2D context unavailable"));
        return;
      }
      ctx.drawImage(img, 0, 0, w, h);
      resolve(canvas);
    };
    img.onerror = (err) => {
      URL.revokeObjectURL(url);
      reject(err);
    };
    img.src = url;
  });
}

function reencodeCanvasAsJpeg(
  canvas: HTMLCanvasElement,
  quality = 0.9
): Promise<HTMLCanvasElement> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      async (blob) => {
        if (!blob) {
          reject(new Error("JPEG re-encoding failed"));
          return;
        }
        try {
          const decoded = await decodeBlobToCanvas(blob);
          resolve(decoded);
        } catch (err) {
          reject(err);
        }
      },
      "image/jpeg",
      quality
    );
  });
}

function rgbaBufferToCanvas(
  buffer: ArrayBuffer,
  width: number,
  height: number
): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    const imageData = new ImageData(new Uint8ClampedArray(buffer), width, height);
    ctx.putImageData(imageData, 0, 0);
  }
  return canvas;
}

export function Workbench() {
  const [activeCase, setActiveCase] = useState<DemoCaseId | "custom" | "forged">(
    "tampered-gcash"
  );
  const [fileName, setFileName] = useState("gcash-receipt-15000.jpg");
  const [locale, setLocale] = useState<Locale>("en");
  const [theme, setTheme] = useState<ThemeMode>("dark");
  const [activeLens, setActiveLens] = useState<LensId>("ela");
  const [viewMode, setViewMode] = useState<ViewMode>("loupe");
  const [gain, setGain] = useState(22);

  const [originalCanvas, setOriginalCanvas] = useState<HTMLCanvasElement | null>(
    null
  );
  const [forensicMaps, setForensicMaps] = useState<
    Partial<Record<LensId, HTMLCanvasElement>>
  >({});
  const [hotspots, setHotspots] = useState<HotspotPin[]>([]);
  const [syntheticUi, setSyntheticUi] = useState<SyntheticUiReport | null>(null);
  const [metadata, setMetadata] = useState<MetadataReport | null>(null);
  const [receipt, setReceipt] = useState<ReceiptAuditResult | null>(null);
  const [baseline, setBaseline] = useState<BaselineAuditResult | null>(null);

  const [isAnalyzingPixels, setIsAnalyzingPixels] = useState(true);
  const [isOcrRunning, setIsOcrRunning] = useState(false);
  const [isForgeOpen, setIsForgeOpen] = useState(false);
  const [isProofOpen, setIsProofOpen] = useState(false);
  const [isForging, setIsForging] = useState(false);
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [isPeekingOriginal, setIsPeekingOriginal] = useState(false);
  const [isDraggingFile, setIsDraggingFile] = useState(false);

  const [activePinId, setActivePinId] = useState<string | null>(null);
  const [focusTarget, setFocusTarget] = useState<{
    cx: number;
    cy: number;
    nonce: number;
  } | null>(null);

  const workerRef = useRef<Worker | null>(null);
  const analysisSeqRef = useRef(0);
  const preferredLensRef = useRef<LensId | undefined>(undefined);
  const gainRef = useRef(gain);
  const remapSeqRef = useRef(0);
  const dragDepthRef = useRef(0);

  useEffect(() => {
    gainRef.current = gain;
  }, [gain]);

  useEffect(() => {
    const root = document.documentElement;
    root.classList.remove("dark", "light");
    root.classList.add(theme);
    try {
      window.localStorage.setItem("sipat-theme", theme);
    } catch {
      // ignore storage errors
    }
  }, [theme]);

  // Initialize background pixel forensics Web Worker
  useEffect(() => {
    const worker = new Worker(
      new URL("../workers/forensics.worker.ts", import.meta.url)
    );
    workerRef.current = worker;

    worker.onmessage = (event: MessageEvent<ForensicsWorkerResponse>) => {
      const msg = event.data;
      if (msg.type === "ANALYZED") {
        if (msg.requestId !== analysisSeqRef.current) return;
        const { width, height, maps } = msg;
        setForensicMaps({
          ela: rgbaBufferToCanvas(maps.ela, width, height),
          coverup: rgbaBufferToCanvas(maps.coverup, width, height),
          noise: rgbaBufferToCanvas(maps.noise, width, height),
          chroma: rgbaBufferToCanvas(maps.chroma, width, height),
        });
        setHotspots(msg.hotspots);
        setSyntheticUi(msg.syntheticUi);
        setIsAnalyzingPixels(false);

        if (msg.hotspots.length > 0) {
          const top = msg.hotspots[0];
          if (!preferredLensRef.current) {
            setActiveLens(top.lens);
          }
          setFocusTarget({
            cx: top.cx,
            cy: Math.min(0.86, Math.max(0.18, top.cy)),
            nonce: Date.now(),
          });
        } else if (msg.syntheticUi.flagged && !preferredLensRef.current) {
          setActiveLens("noise");
        }
      } else if (msg.type === "REMAPPED") {
        if (msg.requestId !== remapSeqRef.current) return;
        const updated = rgbaBufferToCanvas(msg.rgba, msg.width, msg.height);
        setForensicMaps((prev) => ({ ...prev, [msg.lens]: updated }));
      } else if (msg.type === "ERROR") {
        setIsAnalyzingPixels(false);
      }
    };

    return () => {
      worker.terminate();
      workerRef.current = null;
    };
  }, []);

  // Main 3-lane local inspection pipeline
  const inspectBuffer = useCallback(
    async (
      buffer: ArrayBuffer,
      name: string,
      mimeType: string,
      preferredLens?: LensId
    ) => {
      const seq = ++analysisSeqRef.current;
      preferredLensRef.current = preferredLens;
      setFileName(name);
      setIsAnalyzingPixels(true);
      setIsOcrRunning(true);
      setMetadata(null);
      setReceipt(null);
      setBaseline(null);
      setHotspots([]);
      setSyntheticUi(null);
      setActivePinId(null);

      // Lane 1 (~5ms): Binary & Metadata Walker + exifr + C2PA/JUMBF
      const metaPromise = inspectImageMetadata(buffer, name).then((report) => {
        if (seq !== analysisSeqRef.current) return report;
        setMetadata(report);
        const isLowQualityChatJpeg =
          report.binary.format === "JPEG" &&
          report.binary.jpegEstimatedQuality !== null &&
          report.binary.jpegEstimatedQuality <= 76;
        if (preferredLens) {
          setActiveLens(preferredLens);
        } else if (
          report.aiProvenance?.origin === "ai-generated" ||
          report.aiProvenance?.origin === "ai-edited"
        ) {
          setActiveLens("noise");
        } else if (report.binary.format !== "JPEG" || isLowQualityChatJpeg) {
          setActiveLens("coverup");
        } else {
          setActiveLens("ela");
        }
        return report;
      });

      // Decode image once on main thread
      const blob = new Blob([buffer], { type: mimeType || "image/jpeg" });
      const decodedCanvas = await decodeBlobToCanvas(blob);
      if (seq !== analysisSeqRef.current) return;
      setOriginalCanvas(decodedCanvas);

      const ctx = decodedCanvas.getContext("2d", { willReadFrequently: true });
      if (!ctx) {
        setIsAnalyzingPixels(false);
        setIsOcrRunning(false);
        return;
      }

      const { width, height } = decodedCanvas;
      const origImageData = ctx.getImageData(0, 0, width, height);
      // Keep a clean RGBA copy for pixel ink-projection baseline auditing in Lane 3
      const rgbaForBaseline = new Uint8ClampedArray(origImageData.data);

      // Lane 2 (~80-150ms): Re-encode at JPEG Q=90 and dispatch to background Web Worker
      const [metaReport, recompCanvas] = await Promise.all([
        metaPromise,
        reencodeCanvasAsJpeg(decodedCanvas, 0.9),
      ]);
      if (seq !== analysisSeqRef.current) return;

      const recompCtx = recompCanvas.getContext("2d", {
        willReadFrequently: true,
      });
      const recompData = recompCtx
        ? recompCtx.getImageData(0, 0, width, height).data
        : new Uint8ClampedArray(origImageData.data);

      const origCopy = new Uint8ClampedArray(origImageData.data);
      const recompCopy = new Uint8ClampedArray(recompData);

      const worker = workerRef.current;
      if (worker) {
        const req: ForensicsWorkerRequest = {
          type: "ANALYZE",
          requestId: seq,
          width,
          height,
          gain: gainRef.current,
          isNonJpeg: metaReport.binary.format !== "JPEG",
          jpegEstimatedQuality: metaReport.binary.jpegEstimatedQuality,
          hasCameraExif: Boolean(metaReport.exif.make || metaReport.exif.model),
          origRgba: origCopy.buffer as ArrayBuffer,
          recompRgba: recompCopy.buffer as ArrayBuffer,
        };
        worker.postMessage(req, [req.origRgba, req.recompRgba]);
      } else {
        setIsAnalyzingPixels(false);
      }

      // Lane 3 (~1-2s): Local WASM Tesseract OCR -> Receipt Math + Baseline Audit
      try {
        const ocr = await runLocalOcr(decodedCanvas);
        if (seq !== analysisSeqRef.current) return;
        const receiptResult = auditReceiptText(ocr, width, height);
        const baselineResult = auditTypographyBaselines(
          ocr.lines,
          width,
          height,
          rgbaForBaseline,
          receiptResult.amountLineBbox
        );
        if (seq !== analysisSeqRef.current) return;
        setReceipt(receiptResult);
        setBaseline(baselineResult);
      } catch {
        // OCR failure never blocks pixel or binary forensics
      } finally {
        if (seq === analysisSeqRef.current) {
          setIsOcrRunning(false);
        }
      }
    },
    []
  );

  // Boot straight into Hero Demo Case on mount (zero dead air)
  const handleSelectDemo = useCallback(
    async (id: DemoCaseId) => {
      setActiveCase(id);
      const sample = await loadDemoCase(id);
      await inspectBuffer(
        sample.buffer,
        sample.fileName,
        sample.mimeType,
        id === "tampered-gcash"
          ? "coverup"
          : id === "ai-gcash"
            ? "noise"
            : "ela"
      );
    },
    [inspectBuffer]
  );

  useEffect(() => {
    let cancelled = false;
    void loadDemoCase("tampered-gcash").then((sample) => {
      if (cancelled) return;
      return inspectBuffer(
        sample.buffer,
        sample.fileName,
        sample.mimeType,
        "coverup"
      );
    });
    return () => {
      cancelled = true;
    };
  }, [inspectBuffer]);

  const handleUploadFile = useCallback(
    async (file: File) => {
      setActiveCase("custom");
      const buffer = await file.arrayBuffer();
      await inspectBuffer(buffer, file.name, file.type);
    },
    [inspectBuffer]
  );

  const handleLiveForge = useCallback(
    async (opts: ForgeReceiptOptions) => {
      setIsForging(true);
      try {
        const forged = await forgeTamperedReceipt(opts);
        setIsForgeOpen(false);
        setActiveCase("forged");
        await inspectBuffer(
          forged.buffer,
          forged.fileName,
          forged.mimeType,
          opts.style === "png-coverup"
            ? "coverup"
            : opts.style === "ai-synthetic"
              ? "noise"
              : "ela"
        );
      } finally {
        setIsForging(false);
      }
    },
    [inspectBuffer]
  );

  // Instant <15ms gain remapping via cached scalar buffers inside Web Worker
  const handleChangeGain = useCallback(
    (nextGain: number) => {
      setGain(nextGain);
      const worker = workerRef.current;
      if (!worker || !originalCanvas) return;
      const reqId = ++remapSeqRef.current;
      const lenses: LensId[] = [activeLens];
      for (const lens of lenses) {
        const req: ForensicsWorkerRequest = {
          type: "REMAP_GAIN",
          requestId: reqId,
          lens,
          gain: nextGain,
        };
        worker.postMessage(req);
      }
    },
    [activeLens, originalCanvas]
  );

  // Keep newly selected lens synced with current gain
  const handleSelectLens = useCallback(
    (lens: LensId) => {
      setActiveLens(lens);
      const worker = workerRef.current;
      if (!worker || !originalCanvas) return;
      const reqId = ++remapSeqRef.current;
      worker.postMessage({
        type: "REMAP_GAIN",
        requestId: reqId,
        lens,
        gain: gainRef.current,
      } satisfies ForensicsWorkerRequest);
    },
    [originalCanvas]
  );

  // Keyboard shortcuts: 1-4 lenses, L/S/X view modes, Space peek, F Live Forge
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.key === "1") handleSelectLens("ela");
      else if (e.key === "2") handleSelectLens("coverup");
      else if (e.key === "3") handleSelectLens("noise");
      else if (e.key === "4") handleSelectLens("chroma");
      else if (e.key.toLowerCase() === "l") setViewMode("loupe");
      else if (e.key.toLowerCase() === "s") setViewMode("split");
      else if (e.key.toLowerCase() === "x") setViewMode("full");
      else if (e.key.toLowerCase() === "f" && !e.metaKey && !e.ctrlKey) {
        e.preventDefault();
        setIsForgeOpen((v) => !v);
      } else if (e.code === "Space" && !e.repeat) {
        e.preventDefault();
        setIsPeekingOriginal(true);
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === "Space") setIsPeekingOriginal(false);
    };

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
    };
  }, [handleSelectLens]);

  // Global window drag-and-drop
  useEffect(() => {
    const onDragEnter = (e: DragEvent) => {
      e.preventDefault();
      dragDepthRef.current++;
      if (e.dataTransfer?.types.includes("Files")) {
        setIsDraggingFile(true);
      }
    };
    const onDragOver = (e: DragEvent) => {
      e.preventDefault();
    };
    const onDragLeave = (e: DragEvent) => {
      e.preventDefault();
      dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
      if (dragDepthRef.current === 0) setIsDraggingFile(false);
    };
    const onDrop = (e: DragEvent) => {
      e.preventDefault();
      dragDepthRef.current = 0;
      setIsDraggingFile(false);
      const file = e.dataTransfer?.files?.[0];
      if (
        file &&
        (file.type.startsWith("image/") ||
          /\.(png|jpe?g|webp)$/i.test(file.name))
      ) {
        void handleUploadFile(file);
      }
    };

    window.addEventListener("dragenter", onDragEnter);
    window.addEventListener("dragover", onDragOver);
    window.addEventListener("dragleave", onDragLeave);
    window.addEventListener("drop", onDrop);
    return () => {
      window.removeEventListener("dragenter", onDragEnter);
      window.removeEventListener("dragover", onDragOver);
      window.removeEventListener("dragleave", onDragLeave);
      window.removeEventListener("drop", onDrop);
    };
  }, [handleUploadFile]);

  // Combine deterministic signals across all 4 engines into unified verdict + pins
  const { verdictLevel, signalCount, stagePins } = useMemo(() => {
    const t = MESSAGES[locale];
    const items: { severity: "high" | "medium"; text: string }[] = [];

    if (hotspots.length > 0) {
      const top = hotspots[0];
      items.push({
        severity: top.severity,
        text: `${t.hotspotsFound(hotspots.length)} (${top.label ?? t.lenses[top.lens].label} z=${top.zScore.toFixed(1)})`,
      });
    }

    if (syntheticUi?.flagged) {
      items.push({
        severity: "medium",
        text:
          syntheticUi.detectionMode === "dc-mottling"
            ? t.syntheticUiMottleFlag(Math.round(syntheticUi.mottledBlockRatio * 100))
            : t.syntheticUiFlag(Math.round(syntheticUi.noisyBlockRatio * 100)),
      });
    }

    if (metadata) {
      const ai = metadata.aiProvenance;
      if (ai?.origin === "ai-generated") {
        items.push({
          severity: "high",
          text: t.metadataAiGenerated(ai.generator, ai.source),
        });
      } else if (ai?.origin === "ai-edited") {
        items.push({
          severity: "high",
          text: t.metadataAiEdited(ai.generator, ai.source),
        });
      }
      for (const hit of metadata.binary.editorHits) {
        items.push({
          severity: "high",
          text: t.metadataEditorHit(hit.editor, hit.source),
        });
      }
      if (metadata.binary.hasPhotoshopMarker && metadata.binary.editorHits.length === 0) {
        items.push({
          severity: "high",
          text: "JPEG APP13 Adobe Photoshop marker detected",
        });
      }
      if (metadata.binary.extensionMismatch) {
        items.push({
          severity: "medium",
          text: `Extension mismatch: file bytes are ${metadata.binary.format}`,
        });
      }
      for (const f of metadata.findings) {
        if (
          (f.severity === "high" || f.severity === "medium") &&
          f.code !== "AI_GENERATED_PROVENANCE" &&
          f.code !== "AI_EDITED_PROVENANCE" &&
          f.code !== "EDITOR_SIGNATURE" &&
          f.code !== "PHOTOSHOP_MARKER" &&
          f.code !== "EXTENSION_MISMATCH"
        ) {
          items.push({
            severity: f.severity,
            text: f.detail,
          });
        }
      }
    }

    if (receipt?.isReceipt) {
      for (const f of receipt.findings) {
        if (f.code === "AMOUNT_TOTAL_MISMATCH") {
          items.push({
            severity: "high",
            text: t.receiptMismatch(
              `PHP ${(receipt.amount ?? 0).toLocaleString("en-PH", { minimumFractionDigits: 2 })}`,
              `PHP ${(receipt.total ?? 0).toLocaleString("en-PH", { minimumFractionDigits: 2 })}`
            ),
          });
        } else if (f.code === "INVALID_REF_FORMAT") {
          items.push({
            severity: "medium",
            text:
              f.id === "receipt-ref-placeholder"
                ? f.detail
                : t.receiptBadRef(receipt.refNo ?? ""),
          });
        } else if (f.code === "NON_MOBILE_CHROME_ASPECT") {
          items.push({
            severity: "medium",
            text: f.detail,
          });
        } else {
          items.push({
            severity: "medium",
            text: t.receiptBadDate(receipt.dateText ?? ""),
          });
        }
      }
    }

    if (baseline && baseline.anomalies.length > 0) {
      const topDrift = baseline.anomalies[0];
      items.push({
        severity: topDrift.severity,
        text: t.baselineDrift(topDrift.driftPx, topDrift.tokenText),
      });
    }

    const highCount = items.filter((i) => i.severity === "high").length;
    const level: "clean" | "suspicious" | "strong" =
      items.length === 0
        ? "clean"
        : highCount >= 1 || items.length >= 2
          ? "strong"
          : "suspicious";

    const mergedPins: StagePin[] = hotspots.map((h, i) => ({
      id: h.id,
      index: i + 1,
      cx: h.cx,
      cy: h.cy,
      x: h.x,
      y: h.y,
      w: h.w,
      h: h.h,
      severity: h.severity,
      label: h.label
        ? `${h.label} (z=${h.zScore.toFixed(1)})`
        : `${t.lenses[h.lens].label} outlier (z=${h.zScore.toFixed(1)})`,
      recommendedLens: h.lens,
    }));

    return {
      verdictLevel: level,
      signalCount: items.length,
      stagePins: mergedPins,
    };
  }, [hotspots, syntheticUi, metadata, receipt, baseline, locale]);

  const activeForensicCanvas = forensicMaps[activeLens] ?? null;

  const handleFocusCoordinate = useCallback(
    (cx: number, cy: number, recommendedLens?: LensId) => {
      if (recommendedLens && recommendedLens !== activeLens) {
        handleSelectLens(recommendedLens);
      }
      if (viewMode === "full") setViewMode("loupe");
      setFocusTarget({ cx, cy, nonce: Date.now() });
    },
    [activeLens, handleSelectLens, viewMode]
  );

  const handleSelectPin = useCallback(
    (pin: StagePin) => {
      setActivePinId(pin.id);
      if (viewMode === "full") setViewMode("loupe");
      setFocusTarget({
        cx: pin.cx,
        cy: Math.min(0.86, Math.max(0.18, pin.cy)),
        nonce: Date.now(),
      });
    },
    [viewMode]
  );

  const proofCardInput = useMemo<Omit<ProofCardInput, "theme"> | null>(() => {
    if (!originalCanvas || !activeForensicCanvas) return null;
    const t = MESSAGES[locale];
    const verdictTitle =
      verdictLevel === "clean"
        ? t.verdict.clean
        : verdictLevel === "strong"
          ? t.verdict.strong(signalCount)
          : t.verdict.suspicious(signalCount);

    return {
      originalCanvas,
      forensicCanvas: activeForensicCanvas,
      activeLens,
      gain,
      fileName,
      verdictTitle,
      verdictLevel,
      hotspots,
      syntheticUi,
      metadata,
      receipt,
      baseline,
      locale,
    };
  }, [
    originalCanvas,
    activeForensicCanvas,
    activeLens,
    gain,
    fileName,
    verdictLevel,
    signalCount,
    hotspots,
    syntheticUi,
    metadata,
    receipt,
    baseline,
    locale,
  ]);

  const handleExportProof = useCallback(() => {
    if (!proofCardInput) return;
    setIsProofOpen(true);
  }, [proofCardInput]);

  return (
    <div className="h-screen w-screen flex flex-col bg-[var(--bg-stage)] overflow-hidden">
      <TopBar
        activeCase={activeCase}
        locale={locale}
        theme={theme}
        isExportDisabled={!proofCardInput}
        isDrawerOpen={isDrawerOpen}
        onUploadFile={(file) => void handleUploadFile(file)}
        onOpenForge={() => setIsForgeOpen(true)}
        onToggleLocale={() => setLocale((l) => (l === "en" ? "fil" : "en"))}
        onToggleTheme={() => setTheme((cur) => (cur === "dark" ? "light" : "dark"))}
        onExportProof={handleExportProof}
        onToggleDrawer={() => setIsDrawerOpen((o) => !o)}
      />

      <main className="relative flex-1 min-h-0 flex overflow-hidden">
        {/* Left ≥75% Dotted Radar Darkroom Stage */}
        <div className="relative flex-1 min-w-0 h-full flex flex-col">
          {/* Dedicated Demo Samples picture tray separated from header tools */}
          <div className="pointer-events-auto absolute left-3.5 top-1/2 -translate-y-1/2 z-20">
            <DemoSamplesRail
              activeCase={activeCase}
              locale={locale}
              onSelectDemo={(id) => void handleSelectDemo(id)}
            />
          </div>

          <ForensicStage
            originalCanvas={originalCanvas}
            forensicCanvas={activeForensicCanvas}
            activeLens={activeLens}
            viewMode={viewMode}
            gain={gain}
            pins={stagePins}
            activePinId={activePinId}
            focusTarget={focusTarget}
            isPeekingOriginal={isPeekingOriginal}
            isAnalyzingPixels={isAnalyzingPixels}
            isDraggingFile={isDraggingFile}
            locale={locale}
            onSelectPin={handleSelectPin}
            hotspots={hotspots}
          />

          {/* Floating iOS Liquid-Glass Pill Dock */}
          <div className="pointer-events-none absolute bottom-3.5 left-0 right-0 flex justify-center px-3 z-20">
            <LensDock
              activeLens={activeLens}
              viewMode={viewMode}
              gain={gain}
              locale={locale}
              onSelectLens={handleSelectLens}
              onSelectMode={setViewMode}
              onChangeGain={handleChangeGain}
            />
          </div>
        </div>

        {/* Right Highlighted Forensic Evidence Drawer */}
        <EvidenceDrawer
          open={isDrawerOpen}
          locale={locale}
          fileName={fileName}
          hotspots={hotspots}
          syntheticUi={syntheticUi}
          metadata={metadata}
          receipt={receipt}
          baseline={baseline}
          isOcrRunning={isOcrRunning}
          verdictLevel={verdictLevel}
          signalCount={signalCount}
          onFocusCoordinate={handleFocusCoordinate}
        />
      </main>

      <LiveForgeModal
        open={isForgeOpen}
        locale={locale}
        isBusy={isForging}
        onClose={() => setIsForgeOpen(false)}
        onForge={(opts) => void handleLiveForge(opts)}
      />

      <ProofPreviewModal
        open={isProofOpen}
        input={proofCardInput}
        defaultTheme={theme}
        onClose={() => setIsProofOpen(false)}
      />
    </div>
  );
}
