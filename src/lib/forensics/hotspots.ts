import type { HotspotPin, LensId } from "./types";

export interface HotspotDetectorOptions {
  gridCols?: number;
  gridRows?: number;
  zThreshold?: number;
  minTileEnergy?: number;
  maxPins?: number;
}

/**
 * Automated 16x16 Hotspot Grid Detector:
 * Slices a forensic scalar map into tiles, computes each tile's mean energy,
 * identifies localized statistical outliers (z-score > threshold above global mean),
 * merges 4-connected hot tiles into bounding boxes, and emits ranked Anomaly Pins.
 *
 * Authentic uniformly compressed images stay flat across tiles (low z-score or
 * below minTileEnergy), avoiding false alarms.
 */
export function detectHotspots(
  scalar: Float32Array,
  width: number,
  height: number,
  lens: LensId,
  options: HotspotDetectorOptions = {}
): HotspotPin[] {
  const cols = options.gridCols ?? 16;
  const rows = options.gridRows ?? 16;
  const zThreshold = options.zThreshold ?? 2.35;
  const minTileEnergy =
    options.minTileEnergy ?? (lens === "coverup" ? 42 : lens === "ela" ? 28 : 34);
  const maxPins = options.maxPins ?? 5;

  if (width < cols || height < rows) return [];

  const tileW = width / cols;
  const tileH = height / rows;
  const tileEnergy = new Float32Array(cols * rows);

  // Measure mean energy per tile (ignoring extreme 1px image frame border)
  for (let ty = 0; ty < rows; ty++) {
    const yStart = Math.max(1, Math.floor(ty * tileH));
    const yEnd = Math.min(height - 1, Math.floor((ty + 1) * tileH));
    for (let tx = 0; tx < cols; tx++) {
      const xStart = Math.max(1, Math.floor(tx * tileW));
      const xEnd = Math.min(width - 1, Math.floor((tx + 1) * tileW));
      let sum = 0;
      let count = 0;
      for (let y = yStart; y < yEnd; y++) {
        const off = y * width;
        for (let x = xStart; x < xEnd; x++) {
          sum += scalar[off + x];
          count++;
        }
      }
      tileEnergy[ty * cols + tx] = count > 0 ? sum / count : 0;
    }
  }

  // Global mean & stdDev across interior tiles (robust against dark background margins)
  let sum = 0;
  const n = tileEnergy.length;
  for (let i = 0; i < n; i++) sum += tileEnergy[i];
  const mean = sum / n;

  let varSum = 0;
  for (let i = 0; i < n; i++) {
    const d = tileEnergy[i] - mean;
    varSum += d * d;
  }
  const stdDev = Math.sqrt(varSum / n);

  // Uniform image guard: if variance is near zero, there are no localized hotspots
  if (stdDev < 2.5) return [];

  // Mark outlier tiles
  const hot = new Uint8Array(n);
  const zScores = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const z = (tileEnergy[i] - mean) / stdDev;
    zScores[i] = z;
    if (z >= zThreshold && tileEnergy[i] >= minTileEnergy) {
      hot[i] = 1;
    }
  }

  // BFS merge 4-connected outlier tiles into clean bounding boxes
  const visited = new Uint8Array(n);
  const pins: HotspotPin[] = [];

  for (let ty = 0; ty < rows; ty++) {
    for (let tx = 0; tx < cols; tx++) {
      const start = ty * cols + tx;
      if (!hot[start] || visited[start]) continue;

      const queue: number[] = [start];
      visited[start] = 1;
      let minX = tx;
      let maxX = tx;
      let minY = ty;
      let maxY = ty;
      let peakZ = zScores[start];
      let peakEnergy = tileEnergy[start];
      let tileCount = 0;

      while (queue.length > 0) {
        const cur = queue.shift()!;
        const cx = cur % cols;
        const cy = (cur / cols) | 0;
        tileCount++;

        if (cx < minX) minX = cx;
        if (cx > maxX) maxX = cx;
        if (cy < minY) minY = cy;
        if (cy > maxY) maxY = cy;
        if (zScores[cur] > peakZ) peakZ = zScores[cur];
        if (tileEnergy[cur] > peakEnergy) peakEnergy = tileEnergy[cur];

        const neighbors = [
          [cx - 1, cy],
          [cx + 1, cy],
          [cx, cy - 1],
          [cx, cy + 1],
        ];
        for (const [nx, ny] of neighbors) {
          if (nx < 0 || nx >= cols || ny < 0 || ny >= rows) continue;
          const ni = ny * cols + nx;
          if (hot[ni] && !visited[ni]) {
            visited[ni] = 1;
            queue.push(ni);
          }
        }
      }

      // Skip huge regions covering >45% of the entire image (likely a whole photo/header, not a splice)
      if (tileCount > n * 0.45) continue;

      // Skip isolated 1-tile specks on phone OS status-bar / nav-bar edges or marginal z-scores
      if (tileCount === 1 && (minY === 0 || maxY === rows - 1 || peakZ < 3.8)) {
        continue;
      }

      const x = minX / cols;
      const y = minY / rows;
      const w = (maxX - minX + 1) / cols;
      const h = (maxY - minY + 1) / rows;

      pins.push({
        id: `${lens}-${pins.length + 1}`,
        x,
        y,
        w,
        h,
        cx: x + w / 2,
        cy: y + h / 2,
        zScore: Number(peakZ.toFixed(2)),
        peakEnergy: Number(peakEnergy.toFixed(1)),
        lens,
        severity: peakZ >= 3.2 || peakEnergy >= 95 ? "high" : "medium",
      });
    }
  }

  pins.sort((a, b) => b.zScore - a.zScore);
  return pins.slice(0, maxPins).map((pin, idx) => ({
    ...pin,
    id: `${lens}-${idx + 1}`,
  }));
}

/**
 * Deduplicates overlapping pins returned from multiple lenses (e.g., when both
 * ELA and Cover-Up catch the exact same tampered amount box), keeping the
 * highest z-score pin per region.
 */
export function mergeMultiLensHotspots(
  lists: HotspotPin[][],
  maxPins = 5
): HotspotPin[] {
  const all = lists.flat().sort((a, b) => b.zScore - a.zScore);
  const kept: HotspotPin[] = [];

  for (const candidate of all) {
    const overlaps = kept.some((existing) => {
      const dx = Math.abs(existing.cx - candidate.cx);
      const dy = Math.abs(existing.cy - candidate.cy);
      return dx < (existing.w + candidate.w) * 0.45 && dy < (existing.h + candidate.h) * 0.45;
    });
    if (!overlaps) {
      kept.push(candidate);
      if (kept.length >= maxPins) break;
    }
  }

  return kept.map((pin, idx) => ({
    ...pin,
    id: `hotspot-${idx + 1}`,
  }));
}
