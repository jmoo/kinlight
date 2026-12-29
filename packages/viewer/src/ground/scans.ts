import { bundleUrl } from '../core/paths.js';
import { type Level, toneLevels } from './levels.js';
import type { ToneReply, ToneRequest } from './scan.worker.js';

/** An old map's picture, toned for the night map, at its full size and at each half size. */
export interface Scan {
  /** Largest first; `levels[i]` is `2^i` times smaller than the picture. */
  levels: Level[];
}

/** Decodes and tones fetched bytes. Null when they are not a picture of `size`. */
export type Prepare = (blob: Blob, size: { w: number; h: number }) => Promise<Scan | null>;

/** On the page itself, where no worker can be had. */
const prepareHere: Prepare = async (blob, { w, h }) => {
  const image = await createImageBitmap(blob);
  try {
    return image.width === w && image.height === h ? { levels: toneLevels(image) } : null;
  } finally {
    image.close();
  }
};

let toner: Worker | null | undefined;
let asked = 0;
const waiting = new Map<number, { blob: Blob; size: { w: number; h: number }; done: (scan: Scan | null) => void }>();

/** The worker that tones pictures, started once; null where workers or canvases off the page are not to be had. */
function startToner(): Worker | null {
  if (toner !== undefined) return toner;
  try {
    toner = typeof Worker !== 'undefined' && typeof OffscreenCanvas !== 'undefined' ? new Worker(new URL('./scan.worker.ts', import.meta.url), { type: 'module' }) : null;
  } catch {
    toner = null;
  }
  if (!toner) return null;
  toner.onmessage = ({ data }: MessageEvent<ToneReply>) => {
    const job = waiting.get(data.id);
    waiting.delete(data.id);
    job?.done(data.levels ? { levels: data.levels } : null);
  };
  // A worker that cannot start leaves its pictures, and every later one, to the page.
  toner.onerror = () => {
    toner?.terminate();
    toner = null;
    for (const [id, job] of waiting) {
      waiting.delete(id);
      prepareHere(job.blob, job.size).then(job.done, () => job.done(null));
    }
  };
  return toner;
}

/** In a worker where there is one, so decoding and toning a large picture does not hold up the page. */
export const prepareScan: Prepare = (blob, size) => {
  const worker = startToner();
  if (!worker) return prepareHere(blob, size);
  return new Promise((done) => {
    const id = ++asked;
    waiting.set(id, { blob, size, done });
    worker.postMessage({ id, blob, w: size.w, h: size.h } satisfies ToneRequest);
  });
};

/**
 * Fetches an old map's picture at a bundle path and tones it. Null, without fetching, for a path
 * outside the bundle; null for a failed fetch, a picture that cannot be decoded, or one whose
 * size is not the size the bundle gives.
 */
export async function loadScan(
  fetch: typeof globalThis.fetch,
  manifestUrl: string,
  path: string,
  size: { w: number; h: number },
  prepare: Prepare = prepareScan,
): Promise<Scan | null> {
  const url = bundleUrl(manifestUrl, path);
  if (!url) return null;
  try {
    const response = await fetch(url, { credentials: 'same-origin' });
    if (!response.ok) return null;
    return await prepare(await response.blob(), size);
  } catch {
    return null;
  }
}
