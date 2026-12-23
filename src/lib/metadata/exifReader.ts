import exifr from "exifr";

export interface ParsedExifSummary {
  software: string | null;
  creatorTool: string | null;
  make: string | null;
  model: string | null;
  digitalSourceType: string | null;
  credit: string | null;
  userComment: string | null;
  imageDescription: string | null;
  createDate: string | null;
  modifyDate: string | null;
  hasDateDiscrepancy: boolean;
  rawTags: Record<string, string>;
}

function asIsoOrString(val: unknown): string | null {
  if (val instanceof Date && !Number.isNaN(val.getTime())) {
    return val.toISOString();
  }
  if (typeof val === "string" && val.trim().length > 0) {
    return val.trim();
  }
  return null;
}

function decodeExifTextField(val: unknown): string | null {
  if (typeof val === "string") {
    const cleaned = val.replace(/\0+/g, " ").trim();
    return cleaned.length > 0 ? cleaned.slice(0, 4096) : null;
  }
  if (val instanceof Uint8Array && val.byteLength > 0) {
    try {
      const cleaned = new TextDecoder("utf-8", { fatal: false })
        .decode(val.subarray(0, 4096))
        .replace(/\0+/g, " ")
        .trim();
      return cleaned.length > 0 ? cleaned : null;
    } catch {
      return null;
    }
  }
  return null;
}

const EMPTY_EXIF: ParsedExifSummary = {
  software: null,
  creatorTool: null,
  make: null,
  model: null,
  digitalSourceType: null,
  credit: null,
  userComment: null,
  imageDescription: null,
  createDate: null,
  modifyDate: null,
  hasDateDiscrepancy: false,
  rawTags: {},
};

/**
 * Structured EXIF / XMP / ICC / IPTC parser powered by exifr (Context7 verified:
 * explicitly enables xmp, icc, iptc, jfif, and ihdr segments that default to false).
 */
export async function parseExifMetadata(
  buffer: ArrayBuffer
): Promise<ParsedExifSummary> {
  try {
    const parsed = (await exifr.parse(buffer, {
      tiff: true,
      xmp: true,
      icc: true,
      iptc: true,
      jfif: true,
      ihdr: true,
    })) as Record<string, unknown> | undefined;

    if (!parsed || typeof parsed !== "object") {
      return { ...EMPTY_EXIF, rawTags: {} };
    }

    const software = decodeExifTextField(parsed.Software);
    const creatorTool = decodeExifTextField(parsed.CreatorTool);
    const make = decodeExifTextField(parsed.Make);
    const model = decodeExifTextField(parsed.Model);
    const digitalSourceType = decodeExifTextField(
      parsed.DigitalSourceType ?? parsed.digitalSourceType
    );
    const credit = decodeExifTextField(parsed.Credit);
    const userComment = decodeExifTextField(parsed.UserComment);
    const imageDescription = decodeExifTextField(
      parsed.ImageDescription ?? parsed.Description
    );

    const createRaw = parsed.DateTimeOriginal ?? parsed.CreateDate;
    const modifyRaw = parsed.ModifyDate;
    const createDate = asIsoOrString(createRaw);
    const modifyDate = asIsoOrString(modifyRaw);

    let hasDateDiscrepancy = false;
    if (createRaw instanceof Date && modifyRaw instanceof Date) {
      // Flag modification > 60 seconds after original capture
      hasDateDiscrepancy = modifyRaw.getTime() - createRaw.getTime() > 60_000;
    }

    const rawTags: Record<string, string> = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (v === null || v === undefined) continue;
      if (typeof v === "string" || typeof v === "number" || typeof v === "boolean") {
        rawTags[k] = String(v).slice(0, 120);
      } else if (v instanceof Date && !Number.isNaN(v.getTime())) {
        rawTags[k] = v.toISOString();
      }
    }

    return {
      software,
      creatorTool,
      make,
      model,
      digitalSourceType,
      credit,
      userComment,
      imageDescription,
      createDate,
      modifyDate,
      hasDateDiscrepancy,
      rawTags,
    };
  } catch {
    return { ...EMPTY_EXIF, rawTags: {} };
  }
}
