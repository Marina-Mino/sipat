import type { LensId } from "../forensics/types";

export type Locale = "en" | "fil";

export interface Messages {
  demoSamplesTitle: string;
  demoTampered: string;
  demoAuthentic: string;
  demoAiFake: string;
  demoViral: string;
  upload: string;
  forge: string;
  exportProof: string;
  dropToInspect: string;
  dropSubtitle: string;
  analyzingPixels: string;
  runningOcr: string;
  lenses: Record<LensId, { label: string; hint: string }>;
  modes: {
    loupe: string;
    split: string;
    full: string;
  };
  gain: string;
  verdict: {
    clean: string;
    suspicious: (count: number) => string;
    strong: (count: number) => string;
    honestFootnote: string;
    badgeClean: string;
    badgeAlert: string;
  };
  sections: {
    hotspots: string;
    metadata: string;
    receipt: string;
    baseline: string;
  };
  hotspotsEmpty: string;
  hotspotsFound: (count: number) => string;
  syntheticUiFlag: (pct: number) => string;
  syntheticUiMottleFlag: (pct: number) => string;
  pngElaNote: string;
  metadataClean: string;
  metadataEditorHit: (editor: string, source: string) => string;
  metadataAiGenerated: (generator: string, source: string) => string;
  metadataAiEdited: (generator: string, source: string) => string;
  metadataChunksToggle: (count: number) => string;
  receiptNotDetected: string;
  receiptClean: string;
  receiptMismatch: (amount: string, total: string) => string;
  receiptBadRef: (refNo: string) => string;
  receiptBadDate: (dateText: string) => string;
  baselineClean: string;
  baselineDrift: (driftPx: number, token: string) => string;
  forgeModal: {
    title: string;
    subtitle: string;
    forgedAmount: string;
    originalTotal: string;
    style: string;
    styleJpeg: string;
    stylePng: string;
    styleAi: string;
    submit: string;
    cancel: string;
  };
  proofFooter: string;
}

export const MESSAGES: Record<Locale, Messages> = {
  en: {
    demoSamplesTitle: "Samples",
    demoTampered: "Tampered",
    demoAuthentic: "Authentic",
    demoAiFake: "AI fake",
    demoViral: "Viral card",
    upload: "Upload",
    forge: "Forge",
    exportProof: "Export proof",
    dropToInspect: "Drop screenshot to inspect locally",
    dropSubtitle: "PNG, JPEG, or WebP — Zero bytes leave your browser",
    analyzingPixels: "Scanning pixels…",
    runningOcr: "Running local WASM OCR…",
    lenses: {
      ela: {
        label: "ELA",
        hint: "JPEG re-compression delta — highlights re-saved splices",
      },
      coverup: {
        label: "Cover-Up",
        hint: "Near-white band stretch — exposes invisible paint-over boxes",
      },
      noise: {
        label: "Noise",
        hint: "3×3 Laplacian + 8×8 VAE mottling — exposes grain and AI surface clouds",
      },
      chroma: {
        label: "Chroma",
        hint: "YCbCr color fringe + edge pass — catches overlaid font halos",
      },
    },
    modes: {
      loupe: "Loupe",
      split: "Split",
      full: "Full",
    },
    gain: "Gain",
    verdict: {
      clean: "No manipulation signals found",
      suspicious: (n) =>
        n === 1 ? "1 suspicious signal found" : `${n} suspicious signals found`,
      strong: (n) =>
        n === 1
          ? "1 manipulation signal found"
          : `${n} manipulation signals found`,
      honestFootnote:
        "Stripped AI screenshots or HTML clones can appear clean. Always verify funds inside your wallet app.",
      badgeClean: "Verified clean",
      badgeAlert: "Signals detected",
    },
    sections: {
      hotspots: "Pixel hotspots",
      metadata: "Binary & metadata",
      receipt: "Receipt math",
      baseline: "Typography baseline",
    },
    hotspotsEmpty: "Uniform energy across 16×16 grid",
    hotspotsFound: (n) =>
      n === 1 ? "1 localized outlier zone" : `${n} localized outlier zones`,
    syntheticUiFlag: (pct) =>
      `Synthetic UI surface grain across ${pct}% of flat blocks`,
    syntheticUiMottleFlag: (pct) =>
      `Neural VAE surface mottling across ${pct}% of flat blocks`,
    pngElaNote: "Lossless PNG — ELA limited; inspect Cover-Up X-Ray & chunks.",
    metadataClean: "No editor or AI provenance tags in headers",
    metadataEditorHit: (editor, source) => `${editor} detected in ${source}`,
    metadataAiGenerated: (generator, source) =>
      `AI-generated (${generator}) in ${source}`,
    metadataAiEdited: (generator, source) =>
      `AI-edited (${generator}) in ${source}`,
    metadataChunksToggle: (n) => `Inspect ${n} binary segments`,
    receiptNotDetected: "No PH e-wallet receipt layout detected",
    receiptClean: "Amount, fee, total, and ref format match",
    receiptMismatch: (amt, total) => `Amount (${amt}) ≠ Total (${total})`,
    receiptBadRef: (ref) => `Unusual GCash Ref No. (${ref})`,
    receiptBadDate: (dt) => `Suspicious receipt date (${dt})`,
    baselineClean: "Digits aligned on shared baseline",
    baselineDrift: (px, token) =>
      `${px > 0 ? "+" : ""}${px.toFixed(1)}px drift on "${token}"`,
    forgeModal: {
      title: "Live Forge Sandbox",
      subtitle:
        "Synthesize a fresh tampered receipt in-browser and feed it live through Sipat's pipeline.",
      forgedAmount: "Forged display amount (PHP)",
      originalTotal: "Original untouched total (PHP)",
      style: "Tamper method",
      styleJpeg: "JPEG Splice (ELA + Canva tag)",
      stylePng: "PNG Paint-Over (Cover-Up + Photopea tag)",
      styleAi: "AI Generated (C2PA APP11 + neural VAE grain)",
      submit: "Forge & inspect",
      cancel: "Cancel",
    },
    proofFooter: "Inspected locally with Sipat — Zero uploads",
  },
  fil: {
    demoSamplesTitle: "Mga Sample",
    demoTampered: "Edited",
    demoAuthentic: "Totoo",
    demoAiFake: "Gawang AI",
    demoViral: "Viral card",
    upload: "Mag-upload",
    forge: "Mag-forge",
    exportProof: "I-save ang proof",
    dropToInspect: "I-drop ang screenshot para masuri nang lokal",
    dropSubtitle: "PNG, JPEG, o WebP — Walang ina-upload sa server",
    analyzingPixels: "Sinusuri ang pixels…",
    runningOcr: "Binabasa ang resibo (WASM OCR)…",
    lenses: {
      ela: {
        label: "ELA",
        hint: "JPEG compression diff — kita ang pinatong o binagong parte",
      },
      coverup: {
        label: "Cover-Up",
        hint: "Linalantad ang tinakpang puting kahon kahit sa PNG",
      },
      noise: {
        label: "Noise",
        hint: "Pinagkukumpara ang kinis ng pinatong vs tunay na grain",
      },
      chroma: {
        label: "Chroma",
        hint: "Kita ang iba ang kulay o gilid ng in-edit na font",
      },
    },
    modes: {
      loupe: "Loupe",
      split: "Hati",
      full: "Buo",
    },
    gain: "Lakas",
    verdict: {
      clean: "Walang nakitang palatandaan ng edit",
      suspicious: (n) =>
        n === 1
          ? "1 kahina-hinalang palatandaan"
          : `${n} kahina-hinalang palatandaan`,
      strong: (n) =>
        n === 1
          ? "1 matibay na senyales ng edit"
          : `${n} matibay na senyales ng edit`,
      honestFootnote:
        "Puwedeng malinis tingnan ang stripped AI o HTML clone. Laging i-check ang balance sa mismong app.",
      badgeClean: "Walang edit",
      badgeAlert: "May senyales",
    },
    sections: {
      hotspots: "Pixel hotspots",
      metadata: "Binary at metadata",
      receipt: "Kwenta ng resibo",
      baseline: "Linya ng font",
    },
    hotspotsEmpty: "Pantay ang pixels sa buong 16×16 grid",
    hotspotsFound: (n) =>
      n === 1 ? "1 kahina-hinalang bahagi" : `${n} kahina-hinalang bahagi`,
    syntheticUiFlag: (pct) =>
      `Synthetic AI surface grain sa ${pct}% ng flat na background`,
    syntheticUiMottleFlag: (pct) =>
      `May neural VAE mottling sa ${pct}% ng flat na background`,
    pngElaNote: "PNG file ito — mas malinaw sa Cover-Up X-Ray at chunks.",
    metadataClean: "Walang bakas ng editor o AI sa file header",
    metadataEditorHit: (editor, source) => `May bakas ng ${editor} sa ${source}`,
    metadataAiGenerated: (generator, source) =>
      `Gawa ng AI (${generator}) sa ${source}`,
    metadataAiEdited: (generator, source) =>
      `In-edit gamit ang AI (${generator}) sa ${source}`,
    metadataChunksToggle: (n) => `Silipin ang ${n} binary segments`,
    receiptNotDetected: "Hindi e-wallet receipt ang larawang ito",
    receiptClean: "Tugma ang Amount, fee, Total, at Ref No.",
    receiptMismatch: (amt, total) =>
      `Hindi tugma: Amount (${amt}) vs Total (${total})`,
    receiptBadRef: (ref) => `Kakaibang format ng Ref No. (${ref})`,
    receiptBadDate: (dt) => `Kahina-hinalang petsa (${dt})`,
    baselineClean: "Pantay ang linya ng mga numero",
    baselineDrift: (px, token) =>
      `Tabingi ng ${px > 0 ? "+" : ""}${px.toFixed(1)}px sa "${token}"`,
    forgeModal: {
      title: "Live Forge Sandbox",
      subtitle:
        "Gumawa ng bagong pekeng resibo live sa browser at panooring mahuli agad ng Sipat.",
      forgedAmount: "Pekeng amount sa itaas (PHP)",
      originalTotal: "Orihinal na Total sa ibaba (PHP)",
      style: "Paraan ng edit",
      styleJpeg: "JPEG Splice (ELA + Canva tag)",
      stylePng: "PNG Paint-Over (Cover-Up + Photopea tag)",
      styleAi: "Gawa ng AI (C2PA APP11 + neural VAE grain)",
      submit: "Gawin at suriin",
      cancel: "Kanselahin",
    },
    proofFooter: "Sinuri nang lokal gamit ang Sipat — Zero uploads",
  },
};
