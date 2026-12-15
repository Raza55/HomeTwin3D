import type { HAHistoryPoint } from '../types';

export const GRAPH_DIMENSIONS = { padX: 40, padY: 20, w: 300, h: 120, graphH: 80 };

export interface GraphDimensions { padX: number; padY: number; w: number; h: number; graphH: number; right: number; }

/**
 * SVG geometry for a history graph with loops only (no spread arguments, so
 * very long series cannot exceed the engine's argument limit).
 */
export function computeGraphLayout(points: HAHistoryPoint[], dims: GraphDimensions) {
  const numeric = points.map(p => ({ value: parseFloat(p.state), time: new Date(p.last_changed).getTime() }))
    .filter(p => !isNaN(p.value));
  let minVal = Infinity, maxVal = -Infinity, minTime = Infinity, maxTime = -Infinity;
  for (const point of numeric) {
    minVal = Math.min(minVal, point.value); maxVal = Math.max(maxVal, point.value);
    minTime = Math.min(minTime, point.time); maxTime = Math.max(maxTime, point.time);
  }
  const valRange = maxVal - minVal || 1, timeRange = maxTime - minTime || 1;
  const { padX, padY, w, graphH, right } = dims;
  const polylinePoints = numeric.map(p => {
    const x = padX + ((p.time - minTime) / timeRange) * (w - padX - right);
    const y = padY + graphH - ((p.value - minVal) / valRange) * graphH;
    return `${x},${y}`;
  }).join(' ');
  return { count: numeric.length, minVal, maxVal, minTime, maxTime, polylinePoints };
}

/** Keep every history sample; prepare the unchanged SVG path once per data update. */
export function computeGraphGeometry(points: HAHistoryPoint[]) {
  const { count, minVal, maxVal, polylinePoints } = computeGraphLayout(points, { ...GRAPH_DIMENSIONS, right: 0 });
  return { count, minVal, maxVal, polylinePoints };
}

/**
 * Reduce a long numeric history to about maxPoints samples for drawing: per time
 * bucket the lowest and highest sample survive, the first and last sample always.
 * Non numeric states (unavailable, on/off) are kept unchanged. Order is preserved.
 */
export function downsampleHistory(points: HAHistoryPoint[], maxPoints = 600): HAHistoryPoint[] {
  const numericIndex: number[] = [];
  const values: number[] = [];
  const times: number[] = [];
  for (let i = 0; i < points.length; i++) {
    const value = parseFloat(points[i].state);
    const time = Date.parse(points[i].last_changed);
    if (isNaN(value) || isNaN(time)) continue;
    numericIndex.push(i); values.push(value); times.push(time);
  }
  if (numericIndex.length <= maxPoints) return points;
  let start = Infinity, end = -Infinity;
  for (const time of times) { start = Math.min(start, time); end = Math.max(end, time); }
  const buckets = Math.max(1, Math.floor((maxPoints - 2) / 2));
  const span = end - start || 1;
  const low = new Array<number>(buckets).fill(-1);
  const high = new Array<number>(buckets).fill(-1);
  for (let k = 0; k < numericIndex.length; k++) {
    const b = Math.min(buckets - 1, Math.floor(((times[k] - start) / span) * buckets));
    if (low[b] < 0 || values[k] < values[low[b]]) low[b] = k;
    if (high[b] < 0 || values[k] > values[high[b]]) high[b] = k;
  }
  const keep = new Set<number>([numericIndex[0], numericIndex[numericIndex.length - 1]]);
  for (let b = 0; b < buckets; b++) {
    if (low[b] >= 0) keep.add(numericIndex[low[b]]);
    if (high[b] >= 0) keep.add(numericIndex[high[b]]);
  }
  const numeric = new Set(numericIndex);
  const result: HAHistoryPoint[] = [];
  for (let i = 0; i < points.length; i++) if (keep.has(i) || !numeric.has(i)) result.push(points[i]);
  return result;
}
