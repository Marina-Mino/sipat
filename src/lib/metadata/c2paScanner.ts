export type AiOriginKind =
  | "ai-generated"
  | "ai-edited"
  | "camera-signed"
  | "unknown-c2pa";

export interface AiProvenanceHit {
  origin: AiOriginKind;
  generator: string;
  source: string;
  digitalSourceType: string | null;
  hasC2paManifest: boolean;
  snippet: string;
}

export interface App11Fragment {
  instance: number;
  sequence: number;
  payload: Uint8Array;
}

const KNOWN_AI_GENERATORS: { name: string; pattern: RegExp }[] = [
  {
    name: "OpenAI / ChatGPT",
    pattern: /\bopenai\b|\bchatgpt\b|\bgpt-4o\b|\bgpt[\s_-]*image\b|\bdall[\s·-]*e\b/i,
  },
  {
    name: "Google Gemini / Imagen",
    pattern:
      /made\s+with\s+google\s+ai|\bgoogle\s+(?:ai|imagen|gemini)\b|\bimagen[\s_-]*\d|\bgemini[\s_-]*\d|\bnano\s*banana\b|google\.com\/ai/i,
  },
  {
    name: "Adobe Firefly",
    pattern: /adobe\s+firefly|\bfirefly[\s._-]*(?:ai|image|v?\d)/i,
  },
  {
    name: "Microsoft Designer",
    pattern: /microsoft\s+designer|bing\s+image\s+creator|designer\.microsoft/i,
  },
  { name: "Midjourney", pattern: /\bmidjourney\b/i },
  { name: "Meta AI", pattern: /\bmeta\s+ai\b|imagined\s+with\s+ai/i },
  { name: "Ideogram", pattern: /\bideogram\b/i },
  {
    name: "Black Forest Labs (FLUX)",
    pattern: /black\s+forest\s+labs|\bflux[\s._-]*[12]\b/i,
  },
  {
    name: "xAI / Grok",
    pattern: /\bx\.ai\b|\bxai\s+(?:grok|image|inc|llc)\b|\bgrok\s+(?:imagine|image|ai|\d)/i,
  },
  {
    name: "Recraft",
    pattern: /recraft\.ai|\brecraft[\s._-]*(?:ai|v?\d)/i,
  },
  {
    name: "Stability AI",
    pattern: /stability\.ai|stability\s+ai|stable\s+diffusion/i,
  },
  { name: "ByteDance Seedream", pattern: /\bseedream\b|bytedance\s+ai/i },
  { name: "NovelAI", pattern: /\bnovelai\b/i },
];

function decodePrintableText(bytes: Uint8Array, maxBytes = 196_608): string {
  const len = Math.min(bytes.length, maxBytes);
  let out = "";
  for (let i = 0; i < len; i++) {
    const b = bytes[i];
    if (b >= 32 && b <= 126) {
      out += String.fromCharCode(b);
    } else if (b === 9 || b === 10 || b === 13) {
      out += " ";
    } else if (out.length > 0 && out[out.length - 1] !== " ") {
      out += " ";
    }
  }
  return out.replace(/\s+/g, " ").trim();
}

function identifyGenerator(text: string, hasAiSourceType: boolean): string | null {
  for (const { name, pattern } of KNOWN_AI_GENERATORS) {
    if (pattern.test(text)) return name;
  }
  // Only map generic vendor names (Google LLC, Adobe Photoshop) when paired with an explicit AI assertion
  if (hasAiSourceType) {
    if (/google\s+llc|google\s+deepmind|\bgoogle\b/i.test(text)) {
      return "Google AI";
    }
    if (/adobe\s+photoshop|adobe\s+inc/i.test(text)) {
      return "Adobe Generative AI";
    }
    if (/\bmicrosoft\b/i.test(text)) {
      return "Microsoft AI";
    }
    if (/\bmeta\b/i.test(text)) {
      return "Meta AI";
    }
  }
  return null;
}

/**
 * Reassembles fragmented ISO/IEC 19566-5 JPEG APP11 ("JP") JUMBF packets
 * ordered by box instance (En) and 32-bit packet sequence number (Z).
 */
export function reassembleApp11Jumbf(
  fragments: App11Fragment[]
): Uint8Array[] {
  if (fragments.length === 0) return [];
  const byInstance = new Map<number, App11Fragment[]>();
  for (const frag of fragments) {
    const list = byInstance.get(frag.instance) ?? [];
    list.push(frag);
    byInstance.set(frag.instance, list);
  }

  const stores: Uint8Array[] = [];
  for (const list of byInstance.values()) {
    list.sort((a, b) => a.sequence - b.sequence);
    let totalLen = 0;
    for (const f of list) totalLen += f.payload.length;
    const merged = new Uint8Array(totalLen);
    let pos = 0;
    for (const f of list) {
      merged.set(f.payload, pos);
      pos += f.payload.length;
    }
    stores.push(merged);
  }
  return stores;
}

/**
 * Inspects a raw JUMBF / C2PA manifest store (from JPEG APP11, PNG caBX, or WebP C2PA)
 * for IPTC DigitalSourceType and AI generator provenance claims.
 */
export function inspectC2paManifestBytes(
  manifestBytes: Uint8Array,
  sourceLabel: string
): AiProvenanceHit | null {
  if (manifestBytes.length < 16) return null;
  const text = decodePrintableText(manifestBytes);
  const looksLikeC2pa =
    /\bc2pa\b|jumb|jumd|trainedAlgorithmicMedia|compositeWithTrainedAlgorithmicMedia|contentcredentials/i.test(
      text
    );
  if (!looksLikeC2pa) return null;

  const isCompositeAi = /compositeWithTrainedAlgorithmicMedia/i.test(text);
  const isTrainedAi =
    !isCompositeAi && /trainedAlgorithmicMedia|algorithmicMedia/i.test(text);
  const isDigitalCapture =
    !isCompositeAi && !isTrainedAi && /digitalCapture/i.test(text);

  const hasAiAssertion = isCompositeAi || isTrainedAi;
  const generator = identifyGenerator(text, hasAiAssertion);

  if (isCompositeAi) {
    return {
      origin: "ai-edited",
      generator: generator ?? "Generative AI",
      source: sourceLabel,
      digitalSourceType: "compositeWithTrainedAlgorithmicMedia",
      hasC2paManifest: true,
      snippet: "C2PA compositeWithTrainedAlgorithmicMedia",
    };
  }

  if (isTrainedAi || generator !== null) {
    return {
      origin: "ai-generated",
      generator: generator ?? "Generative AI",
      source: sourceLabel,
      digitalSourceType: isTrainedAi ? "trainedAlgorithmicMedia" : null,
      hasC2paManifest: true,
      snippet: isTrainedAi
        ? "C2PA trainedAlgorithmicMedia"
        : `C2PA claim (${generator})`,
    };
  }

  if (isDigitalCapture) {
    return {
      origin: "camera-signed",
      generator: "Camera C2PA",
      source: sourceLabel,
      digitalSourceType: "digitalCapture",
      hasC2paManifest: true,
      snippet: "C2PA digitalCapture (camera-signed)",
    };
  }

  return {
    origin: "unknown-c2pa",
    generator: "C2PA Manifest",
    source: sourceLabel,
    digitalSourceType: null,
    hasC2paManifest: true,
    snippet: "C2PA Content Credentials present",
  };
}

/**
 * Scans XMP XML, PNG text chunks (tEXt / iTXt), WebP XMP, or EXIF text fields
 * for IPTC DigitalSourceType AI labels or open-weights generator prompt chunks
 * (Stable Diffusion Automatic1111/Forge, ComfyUI, InvokeAI, SwarmUI, NovelAI).
 */
export function scanTextForAiProvenance(
  key: string,
  value: string,
  source: string
): AiProvenanceHit | null {
  const k = key.trim().toLowerCase();
  const combined = `${key} ${value}`.replace(/\0+/g, " ").replace(/\s+/g, " ").trim();
  if (!combined) return null;

  // 1. Open-weights Stable Diffusion WebUI / Forge / Fooocus parameters
  if (
    (k === "parameters" || k === "usercomment" || k === "comment" || k === "description") &&
    /\bsteps:\s*\d+/i.test(value) &&
    /\b(?:sampler|cfg\s*scale|seed|model\s*hash|schedule\s*type):/i.test(value)
  ) {
    return {
      origin: "ai-generated",
      generator: "Stable Diffusion (A1111 / Forge)",
      source,
      digitalSourceType: "trainedAlgorithmicMedia",
      hasC2paManifest: false,
      snippet: value.slice(0, 72).trim(),
    };
  }

  // 2. ComfyUI embedded graph JSON ("prompt" or "workflow" PNG chunk)
  if (
    (k === "prompt" || k === "workflow") &&
    /"class_type"\s*:|"nodes"\s*:/i.test(value) &&
    /KSampler|UNETLoader|CLIPTextEncode|VAEDecode|CheckpointLoaderSimple|FluxGuidance/i.test(
      value
    )
  ) {
    return {
      origin: "ai-generated",
      generator: "ComfyUI",
      source,
      digitalSourceType: "trainedAlgorithmicMedia",
      hasC2paManifest: false,
      snippet: `ComfyUI ${k} graph embedded`,
    };
  }

  // 3. InvokeAI / SwarmUI / NovelAI chunk keys
  if (k === "invokeai_metadata" || k === "sd-metadata") {
    return {
      origin: "ai-generated",
      generator: "InvokeAI",
      source,
      digitalSourceType: "trainedAlgorithmicMedia",
      hasC2paManifest: false,
      snippet: `${key} chunk embedded`,
    };
  }
  if (k === "sui_image_params") {
    return {
      origin: "ai-generated",
      generator: "SwarmUI",
      source,
      digitalSourceType: "trainedAlgorithmicMedia",
      hasC2paManifest: false,
      snippet: "SwarmUI generation parameters",
    };
  }

  // 4. IPTC DigitalSourceType inside XMP / EXIF / PNG iTXt
  if (/compositeWithTrainedAlgorithmicMedia/i.test(combined)) {
    const gen = identifyGenerator(combined, true) ?? "Generative AI";
    return {
      origin: "ai-edited",
      generator: gen,
      source,
      digitalSourceType: "compositeWithTrainedAlgorithmicMedia",
      hasC2paManifest: false,
      snippet: "IPTC compositeWithTrainedAlgorithmicMedia",
    };
  }

  if (/trainedAlgorithmicMedia/i.test(combined)) {
    const gen = identifyGenerator(combined, true) ?? "Generative AI";
    return {
      origin: "ai-generated",
      generator: gen,
      source,
      digitalSourceType: "trainedAlgorithmicMedia",
      hasC2paManifest: false,
      snippet: "IPTC trainedAlgorithmicMedia",
    };
  }

  // 5. Explicit AI generator disclosures (e.g. "Made with Google AI", "Midjourney", "OpenAI")
  const explicitGen = identifyGenerator(combined, false);
  if (explicitGen) {
    return {
      origin: "ai-generated",
      generator: explicitGen,
      source,
      digitalSourceType: null,
      hasC2paManifest: false,
      snippet: combined.slice(0, 72),
    };
  }

  return null;
}
