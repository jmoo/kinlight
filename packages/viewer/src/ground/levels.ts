import { toneScan } from '../core/tone.js';

/** A picture to draw from: a canvas, or an image a worker made. */
export type Level = HTMLCanvasElement | OffscreenCanvas | ImageBitmap;

const LEAST_LEVEL = 256;

function canvas(w: number, h: number): HTMLCanvasElement | OffscreenCanvas {
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(w, h);
  return Object.assign(document.createElement('canvas'), { width: w, height: h });
}

function context(c: HTMLCanvasElement | OffscreenCanvas): CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D {
  const ctx = c.getContext('2d');
  if (!ctx) throw new Error('no 2d canvas');
  return ctx as CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
}

/** The picture toned, then halved again and again down to `LEAST_LEVEL` pixels, for drawing small without shimmer. Largest first. */
export function toneLevels(image: CanvasImageSource & { width: number; height: number }): (HTMLCanvasElement | OffscreenCanvas)[] {
  const full = canvas(image.width, image.height);
  const ctx = context(full);
  ctx.drawImage(image, 0, 0);
  const pixels = ctx.getImageData(0, 0, image.width, image.height);
  toneScan(pixels.data, image.width);
  ctx.putImageData(pixels, 0, 0);
  const levels = [full];
  for (let last = full; Math.max(last.width, last.height) > LEAST_LEVEL; ) {
    const next = canvas(Math.max(1, Math.round(last.width / 2)), Math.max(1, Math.round(last.height / 2)));
    const c = context(next);
    c.imageSmoothingQuality = 'high';
    c.drawImage(last, 0, 0, next.width, next.height);
    levels.push(next);
    last = next;
  }
  return levels;
}
