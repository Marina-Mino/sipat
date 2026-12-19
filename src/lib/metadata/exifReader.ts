import exifr from "exifr";

export interface ParsedExifSummary {
  software: string | null;
  creatorTool: string | null;
  make: string | null;
  model: string | null;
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
      return {
        software: null,
        creatorTool: null,
        make: null,
        model: null,
        createDate: null,
        modifyDate: null,
        hasDateDiscrepancy: false,
        rawTags: {},
      };
    }

    const software =
      typeof parsed.Software === "string" ? parsed.Software.trim() : null;
    const creatorTool =
      typeof parsed.CreatorTool === "string" ? parsed.CreatorTool.trim() : null;
    const make = typeof parsed.Make === "string" ? parsed.Make.trim() : null;
    const model = typeof parsed.Model === "string" ? parsed.Model.trim() : null;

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
      createDate,
      modifyDate,
      hasDateDiscrepancy,
      rawTags,
    };
  } catch {
    return {
      software: null,
      creatorTool: null,
      make: null,
      model: null,
      createDate: null,
      modifyDate: null,
      hasDateDiscrepancy: false,
      rawTags: {},
    };
  }
}
