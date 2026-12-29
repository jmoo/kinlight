import type { PlaceKind } from '@kinlight/schema';
import { hash, rng } from '../core/random.js';
import type { Rgb } from './palette.js';
import type { Backdrop } from './types.js';

/** Sky colors per backdrop: zenith, horizon, and the glow that rises from the land. */
export const SKY_COLORS: Record<Backdrop, readonly [Rgb, Rgb, Rgb]> = {
  town: [[5, 6, 15], [12, 16, 40], [255, 170, 90]],
  farm: [[6, 7, 15], [18, 16, 40], [232, 132, 112]],
  hills: [[5, 7, 15], [13, 20, 38], [150, 170, 200]],
  church: [[7, 5, 15], [22, 15, 46], [172, 132, 232]],
  cemetery: [[5, 6, 14], [14, 18, 38], [150, 168, 210]],
  building: [[5, 6, 15], [14, 15, 40], [240, 176, 112]],
  county: [[6, 8, 15], [16, 20, 40], [214, 176, 112]],
  port: [[3, 7, 15], [7, 26, 48], [120, 172, 232]],
};

export function backdropFor(kind: PlaceKind | undefined): Backdrop {
  switch (kind) {
    case 'farm':
    case 'church':
    case 'cemetery':
    case 'building':
    case 'county':
      return kind;
    case 'worship':
      return 'building';
    case 'district':
      return 'county';
    case 'port':
    case 'sea':
      return 'port';
    case 'other':
      return 'hills';
    case 'town':
    case 'city':
    case undefined:
      return 'town';
  }
}

type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

/**
 * A silhouette of the kind of place along the bottom edge of a box whose bottom-left
 * is (x, y). `lit` adds lamplit windows. The same backdrop always draws the same way.
 */
export function drawBackdrop(c: Ctx, key: Backdrop, x: number, y: number, w: number, h: number, fill: string, lit: boolean): void {
  const r = rng(hash(key) * 7 + 11);
  const u = h / 100;
  c.save();
  c.translate(x, y);
  c.fillStyle = fill;
  c.strokeStyle = fill;
  c.lineWidth = Math.max(0.6, 0.7 * u);
  const r0 = r() * 6;
  const gy = (px: number, amp: number, base: number) => {
    const i = (px / w) * 60;
    return -base * u - amp * u * (Math.sin(i * 0.31 + r0) + Math.sin(i * 0.11 + r0 * 1.7) + 2) * 0.5;
  };
  const ground = (amp: number, base: number) => {
    c.beginPath();
    c.moveTo(0, 2);
    for (let i = 0; i <= 60; i++) c.lineTo((i / 60) * w, gy((i / 60) * w, amp, base));
    c.lineTo(w, 2);
    c.closePath();
    c.fill();
  };
  const disc = (cx: number, cy: number, radius: number) => {
    c.beginPath();
    c.arc(cx, cy, radius, 0, Math.PI * 2);
    c.fill();
  };
  const tree = (px: number, by: number, s: number) => {
    c.fillRect(px - 0.8 * u * s, by - 14 * u * s, 1.6 * u * s, 14 * u * s);
    for (let i = 0; i < 6; i++) disc(px + (r() - 0.5) * 14 * u * s, by - (14 + r() * 12) * u * s, (5 + r() * 4) * u * s);
  };
  const win = (px: number, py: number, a: number) => {
    if (!lit) return;
    c.save();
    c.fillStyle = `rgba(255,196,112,${a})`;
    c.fillRect(px, py, 1.6 * u, 2.4 * u);
    c.restore();
  };
  const roof = (points: [number, number][]) => {
    c.beginPath();
    points.forEach(([px, py], i) => (i ? c.lineTo(px, py) : c.moveTo(px, py)));
    c.fill();
  };

  if (key === 'town') {
    ground(1, 7);
    let px = -10 * u;
    while (px < w) {
      const bw = (16 + r() * 24) * u;
      const bh = (20 + r() * 24) * u;
      const by = -7 * u;
      if (r() < 0.14) {
        tree(px + 8 * u, by, 1.1);
        px += 18 * u;
        continue;
      }
      c.fillRect(px, by - bh, bw, bh + 3 * u);
      if (r() < 0.5)
        roof([
          [px - 1 * u, by - bh],
          [px + bw / 2, by - bh - 0.38 * bw],
          [px + bw + 1 * u, by - bh],
        ]);
      else c.fillRect(px - 1 * u, by - bh - 1.8 * u, bw + 2 * u, 1.8 * u);
      if (r() < 0.4) c.fillRect(px + bw * 0.2, by - bh - 7 * u, 3 * u, 6 * u);
      for (let wy = by - bh + 5 * u; wy < by - 6 * u; wy += 7 * u)
        for (let wx = px + 3 * u; wx < px + bw - 3 * u; wx += 5.5 * u) if (r() < 0.2) win(wx, wy, 0.35 + r() * 0.4);
      px += bw + (r() < 0.25 ? 5 * u : 0.6 * u);
    }
  } else if (key === 'farm') {
    ground(6, 8);
    let bx = w * 0.2;
    let by = gy(bx, 6, 8) + 2 * u;
    c.fillRect(bx - 14 * u, by - 17 * u, 28 * u, 19 * u);
    roof([
      [bx - 17 * u, by - 17 * u],
      [bx, by - 31 * u],
      [bx + 17 * u, by - 17 * u],
    ]);
    bx = w * 0.72;
    by = gy(bx, 6, 8) + 2 * u;
    c.fillRect(bx - 12 * u, by - 12 * u, 24 * u, 14 * u);
    roof([
      [bx - 14 * u, by - 12 * u],
      [bx, by - 22 * u],
      [bx + 14 * u, by - 12 * u],
    ]);
    c.fillRect(bx + 6 * u, by - 24 * u, 3 * u, 9 * u);
    c.fillRect(bx - 17 * u, by - 7 * u, 5 * u, 1 * u);
    c.fillRect(bx - 17 * u, by - 7 * u, 1 * u, 8 * u);
    win(bx - 6 * u, by - 8 * u, 0.7);
    win(bx + 3 * u, by - 8 * u, 0.4);
    for (let fx = w * 0.3; fx < w * 0.62; fx += 6 * u) c.fillRect(fx, gy(fx, 6, 8) - 5 * u, 0.9 * u, 6 * u);
    c.beginPath();
    for (let fx = w * 0.3; fx <= w * 0.62; fx += 6 * u) {
      const fy = gy(fx, 6, 8) - 3.4 * u;
      if (fx === w * 0.3) c.moveTo(fx, fy);
      else c.lineTo(fx, fy);
    }
    c.stroke();
    for (const f of [0.06, 0.44, 0.56, 0.9, 0.97]) tree(w * f, gy(w * f, 6, 8) + 1 * u, 1.3 + r() * 0.7);
  } else if (key === 'hills') {
    c.save();
    c.globalAlpha *= 0.35;
    ground(14, 22);
    c.globalAlpha *= 1.6;
    ground(9, 14);
    c.restore();
    ground(4, 6);
  } else if (key === 'church') {
    ground(5, 8);
    const bx = w * 0.56;
    const by = gy(bx, 5, 8) + 3 * u;
    c.fillRect(bx - 4 * u, by - 19 * u, 38 * u, 21 * u);
    roof([
      [bx - 6 * u, by - 19 * u],
      [bx + 15 * u, by - 31 * u],
      [bx + 36 * u, by - 19 * u],
    ]);
    c.fillRect(bx - 12 * u, by - 34 * u, 10 * u, 36 * u);
    roof([
      [bx - 13.5 * u, by - 34 * u],
      [bx - 7 * u, by - 62 * u],
      [bx - 0.5 * u, by - 34 * u],
    ]);
    for (let i = 0; i < 4; i++) win(bx + 2 * u + i * 8 * u, by - 12 * u, 0.35);
    win(bx - 7.8 * u, by - 27 * u, 0.6);
    for (let i = 0; i < 16; i++) {
      const sx = w * (0.1 + r() * 0.38);
      const sy = gy(sx, 5, 8) + 1 * u;
      const sh = (3 + r() * 3) * u;
      c.fillRect(sx, sy - sh, 2.2 * u, sh);
      c.beginPath();
      c.arc(sx + 1.1 * u, sy - sh, 1.1 * u, Math.PI, 0);
      c.fill();
    }
    for (const f of [0.03, 0.82, 0.9, 0.98]) tree(w * f, gy(w * f, 5, 8) + 1 * u, 1.5 + r() * 0.8);
  } else if (key === 'cemetery') {
    ground(3, 8);
    const yew = (px: number, s: number) => {
      const by = gy(px, 3, 8) + 1 * u;
      c.fillRect(px - 1.2 * u * s, by - 8 * u * s, 2.4 * u * s, 8 * u * s);
      for (let i = 0; i < 7; i++) {
        c.beginPath();
        c.ellipse(px + (r() - 0.5) * 4 * u * s, by - (9 + i * 6.5) * u * s, (12 - i * 1.5) * u * s, 5.5 * u * s, 0, 0, Math.PI * 2);
        c.fill();
      }
    };
    for (let sx = w * 0.12 + r() * 4 * u; sx < w * 0.64; sx += (7 + r() * 7) * u) {
      const sy = gy(sx, 3, 8) + 1 * u;
      const pick = r();
      if (pick < 0.08) {
        c.fillRect(sx - 2 * u, sy - 4 * u, 6 * u, 4 * u);
        roof([
          [sx - 0.5 * u, sy - 4 * u],
          [sx + 1 * u, sy - 24 * u],
          [sx + 2.5 * u, sy - 4 * u],
        ]);
      } else if (pick < 0.24) {
        c.fillRect(sx, sy - 17 * u, 2 * u, 17 * u);
        c.fillRect(sx - 3.5 * u, sy - 13 * u, 9 * u, 1.8 * u);
      } else {
        const sh = (8 + r() * 5) * u;
        c.fillRect(sx, sy - sh, 5 * u, sh);
        c.beginPath();
        c.arc(sx + 2.5 * u, sy - sh, 2.5 * u, Math.PI, 0);
        c.fill();
      }
    }
    c.beginPath();
    c.moveTo(w * 0.08, gy(w * 0.08, 3, 8) + 1 * u);
    for (let i = 0; i <= 40; i++) {
      const px = w * (0.08 + (i / 40) * 0.6);
      c.lineTo(px, gy(px, 3, 8) - 3 * u);
    }
    c.lineTo(w * 0.68, gy(w * 0.68, 3, 8) + 1 * u);
    c.closePath();
    c.fill();
    for (const f of [0.08, 0.68]) c.fillRect(w * f - 1.5 * u, gy(w * f, 3, 8) - 6 * u, 3 * u, 7 * u);
    yew(w * 0.76, 1.4);
    for (const f of [0.04, 0.9, 0.98]) tree(w * f, gy(w * f, 3, 8) + 1 * u, 1.3 + r() * 0.6);
  } else if (key === 'building') {
    ground(2, 7);
    const bx = w * 0.55;
    const by = gy(bx, 2, 7) + 2 * u;
    const bw = 58 * u;
    const bh = 34 * u;
    c.fillRect(bx - bw / 2, by - bh, bw, bh + 1 * u);
    c.fillRect(bx - bw / 2 - 1.5 * u, by - bh - 1.6 * u, bw + 3 * u, 1.6 * u);
    roof([
      [bx - bw / 2 + 2 * u, by - bh - 1.6 * u],
      [bx - bw / 2 + 12 * u, by - bh - 9 * u],
      [bx + bw / 2 - 12 * u, by - bh - 9 * u],
      [bx + bw / 2 - 2 * u, by - bh - 1.6 * u],
    ]);
    for (const row of [by - bh + 7 * u, by - bh + 20 * u])
      for (let i = 0; i < 5; i++) if (row < by - bh + 10 * u || i !== 2) win(bx - bw / 2 + 8 * u + i * 10.4 * u, row, 0.3 + r() * 0.4);
    for (const f of [0.08, 0.2, 0.86, 0.96]) tree(w * f, gy(w * f, 2, 7) + 1 * u, 1 + r() * 0.5);
  } else if (key === 'county') {
    c.save();
    c.globalAlpha *= 0.45;
    ground(5, 16);
    for (const f of [0.08, 0.27, 0.33, 0.71, 0.93]) {
      const px = w * (f + r() * 0.03);
      tree(px, gy(px, 5, 16) + 1 * u, 0.35 + r() * 0.25);
    }
    c.restore();
    ground(2, 6);
    for (let px = w * 0.62; px < w * 0.98; px += (2.5 + r() * 2) * u) disc(px, gy(px, 2, 6) - 1.5 * u, (1.6 + r() * 1.6) * u);
    // A few plain houses, small under the open sky: a county or district anywhere.
    for (const [at, bw, bh, pitch] of [
      [0.39, 24, 14, 10],
      [0.43, 18, 19, 9],
      [0.485, 28, 13, 11],
      [0.56, 20, 15, 9],
    ] as const) {
      const hx = w * at;
      const hy = gy(hx, 2, 6) + 2 * u;
      c.fillRect(hx - (bw / 2) * u, hy - bh * u, bw * u, (bh + 1) * u);
      roof([
        [hx - (bw / 2 + 1) * u, hy - bh * u],
        [hx, hy - (bh + pitch) * u],
        [hx + (bw / 2 + 1) * u, hy - bh * u],
      ]);
      win(hx - 4 * u, hy - (bh - 4) * u, 0.5);
    }
    const fx = w * 0.18;
    const fy = gy(fx, 2, 6) + 1 * u;
    c.fillRect(fx - 0.6 * u, fy - 15 * u, 1.2 * u, 15 * u);
    c.save();
    c.translate(fx, fy - 13 * u);
    c.rotate(-0.12);
    c.fillRect(0, -0.7 * u, 7 * u, 1.4 * u);
    c.rotate(0.24);
    c.fillRect(-7 * u, -0.7 * u + 3 * u, 7 * u, 1.4 * u);
    c.restore();
    for (const f of [0.03, 0.68]) tree(w * f, gy(w * f, 2, 6) + 1 * u, 1.1 + r() * 0.5);
  } else {
    c.save();
    c.globalAlpha *= 0.6;
    ground(4, 8);
    c.restore();
    c.fillRect(0, -7 * u, w, 9 * u);
    const ship = (sx: number, s: number) => {
      const by = -6 * u;
      c.beginPath();
      c.moveTo(sx - 24 * u * s, by - 5 * u * s);
      c.lineTo(sx + 26 * u * s, by - 5 * u * s);
      c.lineTo(sx + 20 * u * s, by + 1 * u);
      c.lineTo(sx - 20 * u * s, by + 1 * u);
      c.closePath();
      c.fill();
      c.lineWidth = 0.7 * u;
      c.beginPath();
      c.moveTo(sx + 24 * u * s, by - 6 * u * s);
      c.lineTo(sx + 38 * u * s, by - 11 * u * s);
      c.stroke();
      for (const [dx, mh] of [
        [-13, 46],
        [1, 56],
        [14, 42],
      ] as const) {
        const mx = sx + dx * u * s;
        const top = by - mh * u * s;
        c.lineWidth = 0.9 * u;
        c.beginPath();
        c.moveTo(mx, by - 5 * u * s);
        c.lineTo(mx, top);
        c.stroke();
        c.lineWidth = 0.6 * u;
        for (const f of [0.3, 0.55, 0.8]) {
          const yy = by - 5 * u * s - (mh - 5) * u * s * f;
          const hw = (9 - f * 5) * u * s;
          c.beginPath();
          c.moveTo(mx - hw, yy);
          c.lineTo(mx + hw, yy);
          c.stroke();
        }
        c.lineWidth = 0.35 * u;
        c.beginPath();
        c.moveTo(mx, top);
        c.lineTo(sx + 36 * u * s, by - 10 * u * s);
        c.moveTo(mx, top);
        c.lineTo(sx - 24 * u * s, by - 5 * u * s);
        c.stroke();
      }
    };
    ship(w * 0.36, 1.15);
    ship(w * 0.72, 0.8);
    for (let i = 0; i < 9; i++) c.fillRect(w * 0.03 + i * 5 * u, -13 * u, 1.3 * u, 10 * u);
    c.fillRect(w * 0.02, -13.5 * u, 43 * u, 1.6 * u);
    c.fillRect(w * 0.05, -22 * u, 9 * u, 9 * u);
    c.save();
    c.strokeStyle = 'rgba(160,190,230,.10)';
    c.lineWidth = 0.5 * u;
    for (let i = 0; i < 26; i++) {
      const rx = r() * w;
      const ry = -r() * 5.5 * u;
      c.beginPath();
      c.moveTo(rx, ry);
      c.lineTo(rx + (6 + r() * 14) * u, ry);
      c.stroke();
    }
    c.restore();
  }
  c.restore();
}

/** A sepia plate of a place, as if from an old photograph, for the person panel. */
export function drawPlate(canvas: HTMLCanvasElement, key: Backdrop, seed: string): void {
  const x = canvas.getContext('2d');
  if (!x) return;
  const { width: w, height: h } = canvas;
  const g = x.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, '#b79f72');
  g.addColorStop(0.7, '#d9c69a');
  g.addColorStop(1, '#cdb888');
  x.fillStyle = g;
  x.fillRect(0, 0, w, h);
  drawBackdrop(x, key, 0, h, w, h * 0.68, '#3a2a14', false);
  const r = rng(hash(seed));
  for (let i = 0; i < 5000; i++) {
    x.fillStyle = `rgba(${r() < 0.5 ? '255,240,210' : '40,26,10'},${r() * 0.09})`;
    x.fillRect(r() * w, r() * h, 1.6, 1.6);
  }
  const v = x.createRadialGradient(w / 2, h / 2, h * 0.35, w / 2, h / 2, w * 0.6);
  v.addColorStop(0, 'rgba(60,40,10,0)');
  v.addColorStop(1, 'rgba(40,24,6,.55)');
  x.fillStyle = v;
  x.fillRect(0, 0, w, h);
}
