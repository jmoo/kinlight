import type { PlaceKind } from '@kinlight/schema';
import { type Rgb, rgba } from '../sky/palette.js';

/** A kind of place's mark: SVG path data on a `MARK_GRID` square, all drawn in one color. */
export interface Mark {
  /** Filled solid, with the even-odd rule, so a subpath inside another cuts a hole. */
  fill?: string;
  /** Filled at `FAINT` opacity. */
  faint?: string;
  /** Stroked `MARK_STROKE` wide, with round ends. */
  stroke?: string;
}

export const MARK_GRID = 12;
export const MARK_STROKE = 1.1;
export const FAINT = 0.35;

export const MARKS: Record<PlaceKind, Mark> = {
  town: { fill: 'M1.2 11.2V7.4l2.3-2 2.3 2v3.8ZM5.4 11.2V6l2.7-2.6L10.8 6v5.2Z' },
  city: { fill: 'M1.2 11.2V6.2h2.6v5ZM4.6 11.2V2.2h2.8v9ZM8.2 11.2V4.6h2.6v6.6Z' },
  port: { stroke: 'M7.2 2.3a1.2 1.2 0 1 1-2.4 0a1.2 1.2 0 1 1 2.4 0M6 3.5v7.3M3.8 5h4.4M2.2 7.6c.4 2 1.9 3.2 3.8 3.2s3.4-1.2 3.8-3.2' },
  farm: { fill: 'M2.4 7.9V4.3L6 1.2l3.6 3.1v3.6ZM4.8 7.9h2.4V5.3H4.8Z', stroke: 'M1.4 9.5h9.2M1.4 11.2h9.2' },
  worship: { fill: 'M1.6 11.2V6.4L6 2.6l4.4 3.8v4.8ZM5 11.2V8.4a1 1 0 0 1 2 0v2.8Z' },
  church: { fill: 'M4.2 11.2V6.6L6 3.2l1.8 3.4v1.6L9.4 7 11 8.2v3Z', stroke: 'M6 .3v2.2M5 1.2h2' },
  cemetery: { fill: 'M3.6 10.6V4.9a2.4 2.4 0 0 1 4.8 0v5.7Z', stroke: 'M1.6 11.2h8.8' },
  building: { fill: 'M3 11.2V3.4h6v7.8ZM4.3 4.8h1.2v1.4H4.3ZM6.5 4.8h1.2v1.4H6.5ZM4.3 7.4h1.2v1.4H4.3ZM6.5 7.4h1.2v1.4H6.5Z' },
  district: { faint: 'M1.8 4.4 4.8 2.2 8 3.2l2.4-.6.2 3.8-1.2 2 .6 2-3.6-.6-3.2 1-.8-3.2Z', stroke: 'M1.8 4.4 4.8 2.2 8 3.2l2.4-.6.2 3.8-1.2 2 .6 2-3.6-.6-3.2 1-.8-3.2Z' },
  county: { faint: 'M1.8 4.4 4.8 2.2 8 3.2l2.4-.6.2 3.8-1.2 2 .6 2-3.6-.6-3.2 1-.8-3.2Z', stroke: 'M1.8 4.4 4.8 2.2 8 3.2l2.4-.6.2 3.8-1.2 2 .6 2-3.6-.6-3.2 1-.8-3.2Z' },
  sea: { stroke: 'M1.4 3.8q1.15-1.3 2.3 0t2.3 0 2.3 0 2.3 0M1.4 6.6q1.15-1.3 2.3 0t2.3 0 2.3 0 2.3 0M1.4 9.4q1.15-1.3 2.3 0t2.3 0 2.3 0 2.3 0' },
  other: { fill: 'M8.2 6a2.2 2.2 0 1 1-4.4 0a2.2 2.2 0 1 1 4.4 0Z' },
};

/** Draws a mark `size` CSS pixels square with its top-left at the origin. */
export function drawMark(c: CanvasRenderingContext2D, mark: Mark, size: number, color: Rgb): void {
  c.save();
  c.scale(size / MARK_GRID, size / MARK_GRID);
  if (mark.faint) {
    c.fillStyle = rgba(color, FAINT);
    c.fill(new Path2D(mark.faint), 'evenodd');
  }
  if (mark.fill) {
    c.fillStyle = rgba(color, 1);
    c.fill(new Path2D(mark.fill), 'evenodd');
  }
  if (mark.stroke) {
    c.strokeStyle = rgba(color, 1);
    c.lineWidth = MARK_STROKE;
    c.lineCap = 'round';
    c.lineJoin = 'round';
    c.stroke(new Path2D(mark.stroke));
  }
  c.restore();
}

/** Marks drawn once for each kind, whole CSS pixel size and color, at the device's pixel ratio. */
export class MarkSprites {
  private readonly cache = new Map<string, HTMLCanvasElement>();
  private dpr = 1;

  setDpr(dpr: number): void {
    if (dpr === this.dpr) return;
    this.dpr = dpr;
    this.cache.clear();
  }

  /** A canvas `size` CSS pixels square, plus a pixel of room on each side. */
  get(kind: PlaceKind, size: number, color: Rgb): HTMLCanvasElement {
    const key = `${kind}:${size}:${color.join(',')}`;
    let image = this.cache.get(key);
    if (!image) {
      image = document.createElement('canvas');
      image.width = image.height = Math.ceil((size + 2) * this.dpr);
      const c = image.getContext('2d')!;
      c.scale(this.dpr, this.dpr);
      c.translate(1, 1);
      drawMark(c, MARKS[kind], size, color);
      this.cache.set(key, image);
    }
    return image;
  }
}
