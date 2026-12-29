import { ALPHA, CORE, HALO, type Rgb, rgba } from './palette.js';

/** Sprites are drawn this many times larger than a star at zoom 1, so zooming in stays sharp. */
const OVERSAMPLE = 3;

export interface Sprite {
  image: HTMLCanvasElement;
  /** Radius in CSS pixels at scale 1. */
  radius: number;
}

/** Pre-rendered stars, one per color and light level, made on first use. */
export class Sprites {
  private readonly cache = new Map<string, Sprite>();

  constructor(private dpr: number) {}

  setDpr(dpr: number): void {
    if (dpr === this.dpr) return;
    this.dpr = dpr;
    this.cache.clear();
  }

  get(color: Rgb, level: number, spikes: boolean): Sprite {
    const key = `${color.join(',')}:${level}:${spikes ? 1 : 0}`;
    let sprite = this.cache.get(key);
    if (!sprite) {
      sprite = this.make(color, level, spikes);
      this.cache.set(key, sprite);
    }
    return sprite;
  }

  private make(color: Rgb, level: number, spikes: boolean): Sprite {
    const halo = HALO[level]!;
    const core = CORE[level]!;
    const a = ALPHA[level]!;
    const spike = spikes ? halo * (level === 4 ? 1.9 : 1.45) : 0;
    const radius = Math.max(halo, spike) + 1;
    const scale = OVERSAMPLE * this.dpr;
    const size = Math.ceil(radius * 2 * scale);
    const image = document.createElement('canvas');
    image.width = image.height = size;
    const c = image.getContext('2d')!;
    c.scale(scale, scale);
    const x = radius;
    const y = radius;
    const g = c.createRadialGradient(x, y, 0, x, y, halo);
    g.addColorStop(0, rgba(color, 0.6 * a));
    g.addColorStop(0.25, rgba(color, 0.2 * a));
    g.addColorStop(1, rgba(color, 0));
    c.fillStyle = g;
    c.beginPath();
    c.arc(x, y, halo, 0, Math.PI * 2);
    c.fill();
    if (spike) {
      c.lineWidth = 0.7;
      for (const [dx, dy] of [
        [1, 0],
        [0, 1],
      ] as const) {
        const lg = c.createLinearGradient(x - dx * spike, y - dy * spike, x + dx * spike, y + dy * spike);
        lg.addColorStop(0, rgba(color, 0));
        lg.addColorStop(0.5, rgba(color, 0.6 * a));
        lg.addColorStop(1, rgba(color, 0));
        c.strokeStyle = lg;
        c.beginPath();
        c.moveTo(x - dx * spike, y - dy * spike);
        c.lineTo(x + dx * spike, y + dy * spike);
        c.stroke();
      }
    }
    c.fillStyle = `rgba(255,255,255,${Math.min(1, a * 1.05)})`;
    c.beginPath();
    c.arc(x, y, core * 0.62, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = rgba(color, a);
    c.beginPath();
    c.arc(x, y, core, 0, Math.PI * 2);
    c.fill();
    return { image, radius };
  }
}
