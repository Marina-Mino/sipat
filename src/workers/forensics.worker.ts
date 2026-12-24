/// <reference lib="webworker" />

import { detectCardOverflowHotspots } from "../lib/forensics/cardGeometry";
import { computeChromaEdgeScalar } from "../lib/forensics/chroma";
import { computeCoverUpScalar } from "../lib/forensics/coverup";
import { computeElaScalar } from "../lib/forensics/ela";
import { detectHotspots, mergeMultiLensHotspots } from "../lib/forensics/hotspots";
import { computeNoiseScalar } from "../lib/forensics/noise";
import { renderScalarToRgba } from "../lib/forensics/palette";
import { analyzeSyntheticUiSurface } from "../lib/forensics/syntheticUi";
import { detectTextSpliceHotspots } from "../lib/forensics/textForensics";
import type {
  ForensicsWorkerRequest,
  ForensicsWorkerResponse,
  LensId,
} from "../lib/forensics/types";

let cachedScalars: Record<LensId, Float32Array> | null = null;
let cachedWidth = 0;
let cachedHeight = 0;

self.onmessage = (event: MessageEvent<ForensicsWorkerRequest>) => {
  const msg = event.data;

  try {
    if (msg.type === "ANALYZE") {
      const start = performance.now();
      const orig = new Uint8ClampedArray(msg.origRgba);
      const recomp = new Uint8ClampedArray(msg.recompRgba);
      const {
        width,
        height,
        gain,
        isNonJpeg,
        jpegEstimatedQuality,
        hasCameraExif,
      } = msg;

      const elaScalar = computeElaScalar(orig, recomp, width, height);
      const coverupScalar = computeCoverUpScalar(orig, width, height);
      const noiseScalar = computeNoiseScalar(orig, width, height);
      const chromaScalar = computeChromaEdgeScalar(orig, width, height);
      const syntheticUi = analyzeSyntheticUiSurface(orig, width, height, {
        hasCameraExif,
      });

      cachedScalars = {
        ela: elaScalar,
        coverup: coverupScalar,
        noise: noiseScalar,
        chroma: chromaScalar,
      };
      cachedWidth = width;
      cachedHeight = height;

      let elaSum = 0;
      for (let i = 0; i < elaScalar.length; i++) elaSum += elaScalar[i];
      const elaMeanEnergy = elaScalar.length > 0 ? elaSum / elaScalar.length : 0;

      // Detect localized hotspots across complementary physics:
      // 1. Row-relative Cover-Up X-Ray (off-white / charcoal paint-over patches)
      // 2. Same-row text ink chromaticity & bidirectional JPEG halo ringing (#FFFFFF splices)
      // 3. Receipt card boundary containment (broken AI/SVG sawtooth or card edge overflows)
      // 4. Mid/high-quality JPEG Error Level Analysis
      const coverPins = detectHotspots(coverupScalar, width, height, "coverup", {
        zThreshold: 2.75,
        minTileEnergy: 48,
      });
      const textPins = detectTextSpliceHotspots(orig, width, height, {
        isNonJpeg,
        jpegEstimatedQuality,
      });
      const geomPins = detectCardOverflowHotspots(orig, width, height);
      const skipAutoEla =
        isNonJpeg ||
        (jpegEstimatedQuality !== null && jpegEstimatedQuality <= 76);
      const elaPins = skipAutoEla
        ? []
        : detectHotspots(elaScalar, width, height, "ela", {
            zThreshold: 3.1,
            minTileEnergy: 48,
          });
      const hotspots = mergeMultiLensHotspots(
        [coverPins, textPins, geomPins, elaPins],
        4
      );

      const elaRgba = renderScalarToRgba(elaScalar, gain, "ela");
      const coverupRgba = renderScalarToRgba(coverupScalar, gain, "coverup");
      const noiseRgba = renderScalarToRgba(noiseScalar, gain, "noise");
      const chromaRgba = renderScalarToRgba(chromaScalar, gain, "chroma");

      const response: ForensicsWorkerResponse = {
        type: "ANALYZED",
        requestId: msg.requestId,
        width,
        height,
        maps: {
          ela: elaRgba.buffer as ArrayBuffer,
          coverup: coverupRgba.buffer as ArrayBuffer,
          noise: noiseRgba.buffer as ArrayBuffer,
          chroma: chromaRgba.buffer as ArrayBuffer,
        },
        hotspots,
        syntheticUi,
        elaMeanEnergy: Number(elaMeanEnergy.toFixed(2)),
        elapsedMs: Math.round(performance.now() - start),
      };

      self.postMessage(response, [
        response.maps.ela,
        response.maps.coverup,
        response.maps.noise,
        response.maps.chroma,
      ]);
      return;
    }

    if (msg.type === "REMAP_GAIN") {
      if (!cachedScalars || !cachedWidth || !cachedHeight) return;
      const scalar = cachedScalars[msg.lens];
      const rgba = renderScalarToRgba(scalar, msg.gain, msg.lens);
      const response: ForensicsWorkerResponse = {
        type: "REMAPPED",
        requestId: msg.requestId,
        lens: msg.lens,
        width: cachedWidth,
        height: cachedHeight,
        rgba: rgba.buffer as ArrayBuffer,
      };
      self.postMessage(response, [response.rgba]);
    }
  } catch (err) {
    const response: ForensicsWorkerResponse = {
      type: "ERROR",
      requestId: msg.requestId,
      message: err instanceof Error ? err.message : "Forensics worker error",
    };
    self.postMessage(response);
  }
};
