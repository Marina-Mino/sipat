import type { OcrLine, OcrResult, OcrSymbol, OcrWord } from "./types";

type TesseractWorker = import("tesseract.js").Worker;

let workerPromise: Promise<TesseractWorker> | null = null;
let jobQueue: Promise<unknown> = Promise.resolve();

async function getWorker(): Promise<TesseractWorker> {
  if (!workerPromise) {
    workerPromise = (async () => {
      const { createWorker, OEM } = await import("tesseract.js");
      return createWorker("eng", OEM.LSTM_ONLY, {
        workerPath: "./tesseract/worker.min.js",
        corePath: "./tesseract/core",
        langPath: "./tesseract/lang",
        workerBlobURL: false,
        gzip: true,
      });
    })().catch((err) => {
      // Allow subsequent scans to retry if worker initialization fails
      workerPromise = null;
      throw err;
    });
  }
  return workerPromise;
}

function scaleBbox(
  bbox: { x0: number; y0: number; x1: number; y1: number },
  scale: number
) {
  return {
    x0: bbox.x0 / scale,
    y0: bbox.y0 / scale,
    x1: bbox.x1 / scale,
    y1: bbox.y1 / scale,
  };
}

/**
 * Runs Tesseract.js v7 LSTM OCR locally in a browser Web Worker.
 * Explicitly requests `{ blocks: true }` (disabled by default since v6) so we
 * receive granular word and symbol bounding boxes for typography baseline audits.
 */
export function runLocalOcr(
  sourceCanvas: HTMLCanvasElement
): Promise<OcrResult> {
  // Serialize OCR calls against the single reusable worker to prevent race conditions
  const run = async (): Promise<OcrResult> => {
    const start = performance.now();
    const worker = await getWorker();

    // Upscale narrow mobile screenshots (<= 720px) 2x for crisp digit recognition (per Tesseract docs)
    const scale = sourceCanvas.width <= 720 ? 2 : 1;
    let targetCanvas: HTMLCanvasElement = sourceCanvas;
    if (scale > 1) {
      const up = document.createElement("canvas");
      up.width = sourceCanvas.width * scale;
      up.height = sourceCanvas.height * scale;
      const ctx = up.getContext("2d");
      if (ctx) {
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = "high";
        ctx.drawImage(sourceCanvas, 0, 0, up.width, up.height);
        targetCanvas = up;
      }
    }

    const { data } = await worker.recognize(
      targetCanvas,
      {},
      { text: true, blocks: true }
    );

    const lines: OcrLine[] = [];
    const words: OcrWord[] = [];

    for (const block of data.blocks ?? []) {
      for (const para of block.paragraphs ?? []) {
        for (const line of para.lines ?? []) {
          const mappedWords: OcrWord[] = (line.words ?? [])
            .filter((w) => w.text.trim().length > 0)
            .map((w) => {
              const symbols: OcrSymbol[] = (w.symbols ?? []).map((s) => ({
                text: s.text,
                confidence: s.confidence,
                bbox: scaleBbox(s.bbox, scale),
              }));
              const mapped: OcrWord = {
                text: w.text.trim(),
                confidence: w.confidence,
                bbox: scaleBbox(w.bbox, scale),
                symbols,
              };
              words.push(mapped);
              return mapped;
            });

          if (mappedWords.length > 0) {
            lines.push({
              text: line.text.trim(),
              confidence: line.confidence,
              bbox: scaleBbox(line.bbox, scale),
              words: mappedWords,
            });
          }
        }
      }
    }

    return {
      text: data.text ?? "",
      lines,
      words,
      elapsedMs: Math.round(performance.now() - start),
    };
  };

  const next = jobQueue.then(run, run);
  jobQueue = next.catch(() => undefined);
  return next;
}
