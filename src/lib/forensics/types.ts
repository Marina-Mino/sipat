export type LensId = "ela" | "coverup" | "noise" | "chroma";

export type ViewMode = "loupe" | "split" | "full";

export type Severity = "high" | "medium" | "info";

export interface NormalizedBox {
  /** Left edge in [0..1] */
  x: number;
  /** Top edge in [0..1] */
  y: number;
  /** Width in [0..1] */
  w: number;
  /** Height in [0..1] */
  h: number;
}

export interface HotspotPin extends NormalizedBox {
  id: string;
  /** Center X in [0..1] */
  cx: number;
  /** Center Y in [0..1] */
  cy: number;
  zScore: number;
  peakEnergy: number;
  lens: LensId;
  severity: "high" | "medium";
  /** Optional concise forensic cause label (e.g. "Ink color mismatch", "Text halo splice", "Card edge overflow") */
  label?: string;
}

export interface SyntheticUiReport {
  checked: boolean;
  sampledFlatBlocks: number;
  noisyBlockRatio: number;
  mottledBlockRatio: number;
  meanHighPass: number;
  meanChromaJitter: number;
  meanBlockOscillation: number;
  detectionMode: "none" | "high-grain" | "dc-mottling";
  flagged: boolean;
}

export interface ForensicsWorkerAnalyzeRequest {
  type: "ANALYZE";
  requestId: number;
  width: number;
  height: number;
  gain: number;
  isNonJpeg: boolean;
  jpegEstimatedQuality: number | null;
  hasCameraExif: boolean;
  origRgba: ArrayBuffer;
  recompRgba: ArrayBuffer;
}

export interface ForensicsWorkerRemapRequest {
  type: "REMAP_GAIN";
  requestId: number;
  lens: LensId;
  gain: number;
}

export type ForensicsWorkerRequest =
  | ForensicsWorkerAnalyzeRequest
  | ForensicsWorkerRemapRequest;

export interface ForensicsWorkerAnalyzeResponse {
  type: "ANALYZED";
  requestId: number;
  width: number;
  height: number;
  maps: Record<LensId, ArrayBuffer>;
  hotspots: HotspotPin[];
  syntheticUi: SyntheticUiReport;
  elaMeanEnergy: number;
  elapsedMs: number;
}

export interface ForensicsWorkerRemapResponse {
  type: "REMAPPED";
  requestId: number;
  lens: LensId;
  width: number;
  height: number;
  rgba: ArrayBuffer;
}

export interface ForensicsWorkerErrorResponse {
  type: "ERROR";
  requestId: number;
  message: string;
}

export type ForensicsWorkerResponse =
  | ForensicsWorkerAnalyzeResponse
  | ForensicsWorkerRemapResponse
  | ForensicsWorkerErrorResponse;
