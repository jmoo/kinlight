import type { Rgb } from '../sky/palette.js';

/** What a scan's ground becomes, its paper or a blueprint's blue: a warm gray a step above the night land, so the map's extent reads. */
export const PAPER: Rgb = [40, 38, 42];
/** What a scan's strongest ink becomes, dark ink on paper or pale lines on a blueprint: a soft parchment light, dimmer than the names and pins drawn over it. */
export const INK: Rgb = [184, 171, 145];
/** How much of a scan's own color is kept in its ink, once the ground's own cast is taken out, from 0 to 1. */
export const TINT = 0.45;
/** The share of `TINT` kept on the ground, enough for a hand-colored wash to show and too little for blotches to. */
const GROUND_TINT = 0.4;

/** The share of the sheet's width and height, around its middle, that the ground and ink are read from; margins and borders lie outside it. */
const MIDDLE = 0.7;
/** Bins of a histogram summed together when following the ground out from its middle, so grain does not break it. */
const SMOOTH = 7;
/** The ground runs out from its median as far as each run of `SMOOTH` bins holds this share of the pixels, or this share of the run at the median, whichever is more. */
const GROUND_EDGE = 0.01;
const GROUND_EDGE_OF_MIDDLE = 0.05;
/** A sheet whose ground holds less than this share of its middle cannot be read either way, and is read as paper. */
const LEAST_GROUND = 0.55;
/** Ink lighter than the ground is taken only when its weight is this many times the weight of anything darker; otherwise the sheet is read as paper. */
const PALE_MARGIN = 1.5;
/** The sheet is cut into about this many cells across its longer side to find the ground under each part of it. */
const CELLS = 80;
/** Within a cell, the ground is the luma this share of the way from the ink's side, so a cell crowded with lettering still finds its paper. */
const CELL_GROUND = 0.7;
/** Ink is what stands more than this far beyond the ground's grain; the ink's strength is where this share of it is weaker. Ink at or past that strength is drawn in full. */
const INK_GAP = 8;
const INK_MIDDLE = 0.5;
/** The least distance, in luma, from the ground's edge to the ink's far end. */
const LEAST_SPAN = 24;

/** Rec. 709 luma from 0 to 255, as integer arithmetic. */
const luma = (r: number, g: number, b: number) => (54 * r + 183 * g + 19 * b) >> 8;

export type InkSide = 'dark' | 'pale';

/** How a scan is read: which side its ink is on, how far ink stands from the ground under it, and the ground's own color. */
export interface ScanReading {
  /** `dark`: dark ink on pale paper. `pale`: pale lines on a dark ground, as on a blueprint, photostat or negative. */
  ink: InkSide;
  /** How far, in luma toward the ink, a pixel may stand from the ground under it and still be ground: its grain. */
  edge: number;
  /** How far ink at full strength stands from the ground under it. */
  far: number;
  /** The ground's mean color less its luma, per channel: a yellowed sheet's yellow, a blueprint's blue. */
  cast: Rgb;
}

/** The pixels of the sheet's middle, sampled evenly, as indices into the RGBA bytes. */
function* middle(width: number, height: number): Generator<number> {
  const x0 = Math.floor((width * (1 - MIDDLE)) / 2);
  const y0 = Math.floor((height * (1 - MIDDLE)) / 2);
  const step = Math.max(1, Math.floor(Math.sqrt((width * height) / 400_000)));
  for (let y = y0; y < height - y0; y += step) for (let x = x0; x < width - x0; x += step) yield (y * width + x) * 4;
}

/** The bin below which `share` of a histogram's `total` lies. */
function percentile(histogram: ArrayLike<number>, total: number, share: number): number {
  for (let v = 0, seen = 0; v < histogram.length; v++) if ((seen += histogram[v]!) >= share * total) return v;
  return histogram.length - 1;
}

/** The unbroken run of well-filled bins around a histogram's median, and the share of it they hold. */
function bulk(histogram: ArrayLike<number>, total: number): { low: number; high: number; share: number } {
  const run = (v: number) => {
    let sum = 0;
    for (let d = -(SMOOTH >> 1); d <= SMOOTH >> 1; d++) sum += histogram[Math.min(histogram.length - 1, Math.max(0, v + d))]!;
    return sum;
  };
  const median = percentile(histogram, total, 0.5);
  const edge = Math.max(GROUND_EDGE * total, GROUND_EDGE_OF_MIDDLE * run(median));
  let low = median;
  let high = median;
  while (low > 0 && run(low - 1) > edge) low--;
  while (high < histogram.length - 1 && run(high + 1) > edge) high++;
  let held = 0;
  for (let v = low; v <= high; v++) held += histogram[v]!;
  return { low, high, share: held / total };
}

/**
 * Which side a sheet's ink is on, read from the luma of its middle: the ground is the bulk of the
 * histogram around its median, and the ink what lies beyond it, weighed by how far. Pale ink must
 * clearly outweigh dark, and the ground must hold most of the sheet, so a sheet that could be
 * read either way is read as paper.
 */
function inkSide(rgba: Uint8ClampedArray, width: number): InkSide {
  const histogram = new Float64Array(256);
  let total = 0;
  for (const i of middle(width, rgba.length / 4 / width)) {
    histogram[luma(rgba[i]!, rgba[i + 1]!, rgba[i + 2]!)]!++;
    total++;
  }
  const { low, high, share } = bulk(histogram, total);
  if (share < LEAST_GROUND) return 'dark';
  let dark = 0;
  let pale = 0;
  for (let v = 0; v < low; v++) dark += histogram[v]! * (low - v);
  for (let v = high + 1; v < 256; v++) pale += histogram[v]! * (v - high);
  return pale > PALE_MARGIN * dark ? 'pale' : 'dark';
}

/**
 * The ground under every pixel, as luma: each cell's ground, taken `CELL_GROUND` of the way from
 * the ink's side, blended between cell centers. Blotches, foxing and a sheet darkening toward its
 * edges are all ground, however far they wander from the sheet's middle.
 */
function groundUnder(rgba: Uint8ClampedArray, width: number, ink: InkSide): Float32Array {
  const height = rgba.length / 4 / width;
  const size = Math.max(8, Math.ceil(Math.max(width, height) / CELLS));
  const cols = Math.ceil(width / size);
  const rows = Math.ceil(height / size);
  const histograms = new Uint16Array(cols * rows * 256);
  for (let y = 0; y < height; y++) {
    const row = Math.floor(y / size) * cols;
    for (let x = 0, i = y * width * 4; x < width; x++, i += 4) histograms[(row + Math.floor(x / size)) * 256 + luma(rgba[i]!, rgba[i + 1]!, rgba[i + 2]!)]!++;
  }
  const share = ink === 'dark' ? CELL_GROUND : 1 - CELL_GROUND;
  const cells = new Float32Array(cols * rows);
  for (let c = 0; c < cells.length; c++) {
    const histogram = histograms.subarray(c * 256, c * 256 + 256);
    let total = 0;
    for (let v = 0; v < 256; v++) total += histogram[v]!;
    cells[c] = percentile(histogram, total, share);
  }
  const under = new Float32Array(width * height);
  for (let y = 0; y < height; y++) {
    const fy = Math.min(rows - 1, Math.max(0, (y + 0.5) / size - 0.5));
    const r0 = Math.floor(fy);
    const r1 = Math.min(rows - 1, r0 + 1);
    const ty = fy - r0;
    for (let x = 0; x < width; x++) {
      const fx = Math.min(cols - 1, Math.max(0, (x + 0.5) / size - 0.5));
      const c0 = Math.floor(fx);
      const c1 = Math.min(cols - 1, c0 + 1);
      const tx = fx - c0;
      const top = cells[r0 * cols + c0]! * (1 - tx) + cells[r0 * cols + c1]! * tx;
      const bottom = cells[r1 * cols + c0]! * (1 - tx) + cells[r1 * cols + c1]! * tx;
      under[y * width + x] = top * (1 - ty) + bottom * ty;
    }
  }
  return under;
}

/** How far a pixel stands from the ground under it toward the ink, from -255 to 255, as an index from 0 to 510. */
const standing = (ink: InkSide, l: number, ground: number) => 255 + Math.round(ink === 'dark' ? ground - l : l - ground);

function read(rgba: Uint8ClampedArray, width: number, ink: InkSide, under: Float32Array): ScanReading {
  const histogram = new Float64Array(511);
  let total = 0;
  for (const i of middle(width, rgba.length / 4 / width)) {
    histogram[standing(ink, luma(rgba[i]!, rgba[i + 1]!, rgba[i + 2]!), under[i / 4]!)]!++;
    total++;
  }
  const { high } = bulk(histogram, total);
  const cast: [number, number, number] = [0, 0, 0];
  let counted = 0;
  for (const i of middle(width, rgba.length / 4 / width)) {
    const l = luma(rgba[i]!, rgba[i + 1]!, rgba[i + 2]!);
    if (standing(ink, l, under[i / 4]!) > high) continue;
    cast[0] += rgba[i]! - l;
    cast[1] += rgba[i + 1]! - l;
    cast[2] += rgba[i + 2]! - l;
    counted++;
  }
  const edge = Math.max(0, high - 255);
  const beyond = histogram.map((count, v) => (v - 255 > edge + INK_GAP ? count : 0));
  const inked = beyond.reduce((sum, count) => sum + count, 0);
  const far = Math.max(inked ? percentile(beyond, inked, INK_MIDDLE) - 255 : 0, edge + LEAST_SPAN);
  const n = Math.max(1, counted);
  return { ink, edge, far, cast: [cast[0] / n, cast[1] / n, cast[2] / n] };
}

/**
 * Reads a scan, as RGBA bytes `width` pixels across: which side its ink is on, and, against the
 * ground under each pixel, how far grain reaches and how far the ink stands out.
 */
export function readScan(rgba: Uint8ClampedArray, width: number): ScanReading {
  const ink = inkSide(rgba, width);
  return read(rgba, width, ink, groundUnder(rgba, width, ink));
}

/**
 * Turns a scanned map, as RGBA bytes `width` pixels across, into a night print in place, as
 * `readScan` reads it. A pixel within the ground's grain of the ground under it becomes `PAPER`,
 * so blotches and foxing stay quiet; beyond it, toward the ink, pixels rise to `INK`. A little of
 * each pixel's own color, less the ground's cast, is kept, less of it on the ground than in the
 * ink. Alpha is left as it is.
 */
export function toneScan(rgba: Uint8ClampedArray, width: number): ScanReading {
  const ink = inkSide(rgba, width);
  const under = groundUnder(rgba, width, ink);
  const reading = read(rgba, width, ink, under);
  const { edge, far, cast } = reading;
  const base = [new Float32Array(511), new Float32Array(511), new Float32Array(511)] as const;
  const tint = new Float32Array(511);
  for (let s = 0; s < 511; s++) {
    const t = Math.min(1, Math.max(0, (s - 255 - edge) / (far - edge))) ** 0.8;
    tint[s] = TINT * (GROUND_TINT + (1 - GROUND_TINT) * t);
    for (let c = 0; c < 3; c++) base[c]![s] = PAPER[c]! + t * (INK[c]! - PAPER[c]!) - tint[s]! * cast[c]!;
  }
  for (let i = 0, p = 0; i < rgba.length; i += 4, p++) {
    const r = rgba[i]!;
    const g = rgba[i + 1]!;
    const b = rgba[i + 2]!;
    const l = luma(r, g, b);
    const s = standing(ink, l, under[p]!);
    const k = tint[s]!;
    rgba[i] = base[0][s]! + k * (r - l);
    rgba[i + 1] = base[1][s]! + k * (g - l);
    rgba[i + 2] = base[2][s]! + k * (b - l);
  }
  return reading;
}
