import { planiRadius, type Mode, type TimeScale } from '../core/layout.js';
import { hash, rng } from '../core/random.js';
import type { LinkKind } from '../core/constellations.js';
import {
  CARE_COLOR,
  CARE_DASH,
  CORE,
  HALO,
  LIGHT_COLORS,
  LINEAGE_COLORS,
  LIVING_COLOR,
  LIVING_LEVEL,
  PARENT_COLOR,
  PLACEHOLDER_COLOR,
  type Rgb,
  rgba,
  SANS,
  SERIF,
  TIE_COLOR,
  TRUNK_COLOR,
} from './palette.js';
import { drawBackdrop, SKY_COLORS } from './scenes.js';
import { Sprites } from './sprites.js';
import { labelAt } from './hit.js';
import { markerMoved, Glides, type LabelRequest, type MarkerRequest, type Placement, placeLabels, type GlideTarget } from './labels.js';
import { type Links, linksBySystem, linksToDraw } from './lines.js';
import type { Backdrop, Frame, Renderer, SceneSystem, SkyScene, SkyState, Star, Target, TieLine } from './types.js';

interface FieldStar {
  x: number;
  y: number;
  a: number;
  s: number;
  c: string;
}

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

const overlaps = (b: Box, boxes: Box[]) => boxes.some((o) => b.x < o.x + o.w && b.x + b.w > o.x && b.y < o.y + o.h && b.y + b.h > o.y);
const DASH: Record<string, number[]> = { record: [], published: [5, 4], inferred: [5, 4], family: [5, 4], trees: [1, 4.5] };
const LINK_COLOR: Record<LinkKind, Rgb> = { parent: PARENT_COLOR, tie: TIE_COLOR, care: CARE_COLOR };
/** Markers for the links of the system being visited, when none of their people is in focus. */
const QUIET_MARKERS = 6;
const MARKER_FONT = `11.5px ${SANS}`;

/** In a plain sky, no background star is drawn this close to the edge, in CSS pixels. */
const PLAIN_EDGE = 24;

export interface CanvasOptions {
  /** For a picture: draws only the system being visited, with no words, no links to other systems, and clean edges. */
  plain?: boolean;
}

/** How much of the foot of a sky this high the skyline takes, in CSS pixels. */
export function horizonHeight(height: number): number {
  return Math.min(height * 0.19, 165);
}

/** The sky on a 2D canvas. */
export class Canvas2DRenderer implements Renderer {
  private readonly ctx: CanvasRenderingContext2D;
  private readonly sprites: Sprites;
  private scene: SkyScene | null = null;
  private phase = new Float32Array(0);
  /** Star indices, brightest first, for label priority. */
  private byLight: number[] = [];
  /** Per system, the years marked on its date scales. */
  private years: number[][] = [];
  /** What can be picked besides stars, as drawn in the last frame. */
  private hits: { box: Box; target: Target }[] = [];
  private segments: { x1: number; y1: number; x2: number; y2: number; bridge: number }[] = [];
  /** Each name drawn in the last frame clearly enough to pick, by star, in drawing order. */
  private named: [number, Box][] = [];
  private width = 0;
  private height = 0;
  private dpr = 1;
  private haze: HTMLCanvasElement | null = null;
  private field: FieldStar[] = [];
  private horizon = new Map<Backdrop, HTMLCanvasElement>();
  private from: Backdrop = 'town';
  private to: Backdrop = 'town';
  private fade = 1;
  private glow = 0.16;
  /** How much of the faint web is drawn, from 0 to 1. */
  private web = 0;
  private links: Links[] = [];
  /** The last frame's labels and markers, which the next frame keeps where it can. */
  private placement: Placement | null = null;
  /** Each drawn label's offset from its star and its opacity, eased toward where it was last placed. */
  private readonly labels = new Glides<number, StarLabel>();
  private grid: Record<Mode, number> = { dome: 1, plani: 0, tree: 0 };
  private last = -1;
  private widths = new Map<string, number>();

  private readonly plain: boolean;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    { plain = false }: CanvasOptions = {},
  ) {
    this.plain = plain;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) throw new Error('no 2d canvas');
    this.ctx = ctx;
    this.sprites = new Sprites(1);
  }

  setScene(scene: SkyScene): void {
    this.scene = scene;
    this.phase = Float32Array.from(scene.stars, (s, i) => ((hash(`${i}:${s.label}`) % 6283) / 1000) - Math.PI);
    this.byLight = scene.stars.map((_, i) => i).sort((a, b) => scene.stars[b]!.light - scene.stars[a]!.light || a - b);
    this.years = scene.systems.map((system) => centuryMarks(system.scale));
    this.links = linksBySystem(scene);
    this.labels.clear();
    this.placement = null;
  }

  resize(width: number, height: number, dpr: number): void {
    this.width = width;
    this.height = height;
    this.dpr = dpr;
    this.canvas.width = Math.round(width * dpr);
    this.canvas.height = Math.round(height * dpr);
    this.sprites.setDpr(dpr);
    this.horizon.clear();
    this.makeField();
  }

  hitRadius(star: Star, zoom: number): number {
    const level = star.living ? LIVING_LEVEL : star.light;
    return Math.max(13, HALO[level]! * this.starScale(zoom) * 0.8);
  }

  labelAt(x: number, y: number): number {
    return labelAt(this.named, x, y);
  }

  target(x: number, y: number, lines: boolean): Target | null {
    for (const h of this.hits) if (x >= h.box.x && x <= h.box.x + h.box.w && y >= h.box.y && y <= h.box.y + h.box.h) return h.target;
    if (!lines) return null;
    for (const g of this.segments) if (segmentDistance(x, y, g.x1, g.y1, g.x2, g.y2) < 6) return { bridge: g.bridge };
    return null;
  }

  destroy(): void {
    this.horizon.clear();
    this.haze = null;
  }

  private starScale(zoom: number): number {
    return Math.pow(Math.max(0.5, zoom), 0.42) * Math.max(0.8, Math.min(1.25, this.width / 1400));
  }

  private makeField(): void {
    const w = this.width * 1.3;
    const h = this.height * 1.3;
    const haze = document.createElement('canvas');
    haze.width = Math.max(1, Math.round(w));
    haze.height = Math.max(1, Math.round(h));
    const b = haze.getContext('2d')!;
    const r = rng(4242);
    for (let i = 0; i < 9; i++) {
      const f = i / 8;
      const bx = w * (0.05 + f * 0.9);
      const by = h * (0.78 - f * 0.62) + (r() - 0.5) * 60;
      const g = b.createRadialGradient(bx, by, 0, bx, by, 260 + r() * 160);
      g.addColorStop(0, 'rgba(150,160,220,.05)');
      g.addColorStop(1, 'rgba(150,160,220,0)');
      b.fillStyle = g;
      b.fillRect(0, 0, w, h);
    }
    this.haze = haze;
    const n = Math.round((this.width * this.height) / 1150);
    this.field = [];
    for (let i = 0; i < n; i++) {
      let x = r() * 1.3;
      let y = r() * 1.3;
      if (i % 3 === 0) {
        const f = r();
        x = 1.3 * (0.02 + f * 0.96) + (r() - 0.5) * 0.09;
        y = 1.3 * (0.8 - f * 0.64) + (r() + r() + r() - 1.5) * 0.16;
      }
      const m = r();
      this.field.push({
        x,
        y,
        a: 0.07 + m * m * 0.3,
        s: m > 0.97 ? 1.5 : m > 0.8 ? 1.1 : 0.8,
        c: `${(172 + r() * 40) | 0},${(182 + r() * 34) | 0},${(212 + r() * 30) | 0}`,
      });
    }
  }

  draw(frame: Frame, state: SkyState): boolean {
    const scene = this.scene;
    const c = this.ctx;
    const { width: W, height: H, camera, screen } = frame;
    const dt = this.last < 0 ? 0 : Math.min(0.1, frame.time - this.last);
    this.last = frame.time;
    const ease = (rate: number) => (frame.motion ? 1 - Math.exp(-dt * rate) : 1);

    if (state.backdrop !== this.to) {
      this.from = this.to;
      this.to = state.backdrop;
      this.fade = 0;
    }
    this.fade = frame.motion ? Math.min(1, this.fade + dt * 1.1) : 1;
    const focus = state.selected >= 0 ? state.selected : state.hovered;
    const glowTarget = state.selected >= 0 ? 0.3 : 0.16;
    this.glow += (glowTarget - this.glow) * ease(2.4);
    const webTarget = !frame.overview && !frame.travel ? 1 : 0;
    this.web += (webTarget - this.web) * ease(3.2);
    if (Math.abs(webTarget - this.web) < 0.01) this.web = webTarget;
    let moving = this.fade < 1 || Math.abs(glowTarget - this.glow) > 0.002 || this.web !== webTarget;
    for (const m of ['dome', 'plani', 'tree'] as const) {
      const goal = m === state.mode ? 1 : 0;
      this.grid[m] += (goal - this.grid[m]) * ease(4.8);
      if (Math.abs(goal - this.grid[m]) > 0.01) moving = true;
      else this.grid[m] = goal;
    }

    const A = SKY_COLORS[this.from];
    const B = SKY_COLORS[this.to];
    const sky = [0, 1, 2].map((i) => [0, 1, 2].map((j) => A[i]![j]! + (B[i]![j]! - A[i]![j]!) * this.fade)) as unknown as [Rgb, Rgb, Rgb];

    c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    c.globalAlpha = 1;
    c.globalCompositeOperation = 'source-over';
    const g = c.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, `rgb(${sky[0].join(',')})`);
    g.addColorStop(0.62, `rgb(${sky[1].join(',')})`);
    g.addColorStop(1, `rgb(${sky[1].map((v, i) => v * 0.75 + sky[2][i]! * 0.11).join(',')})`);
    c.fillStyle = g;
    c.fillRect(0, 0, W, H);

    const k = camera.current.k;
    const ox = -W * 0.15 - camera.current.x * k * 0.04;
    const oy = -H * 0.15 - (camera.current.y + 700) * k * 0.04;
    if (this.haze) c.drawImage(this.haze, ox, oy, W * 1.3, H * 1.3);

    const z = this.starScale(camera.zoom);
    const n = scene ? scene.stars.length : 0;
    this.drawField(c, ox, oy, W, H, z, screen, n);

    const hg = c.createRadialGradient(W / 2, H + 40, 0, W / 2, H + 40, Math.max(W * 0.62, H * 0.9));
    hg.addColorStop(0, rgba(sky[2], this.glow));
    hg.addColorStop(0.5, rgba(sky[2], this.glow * 0.3));
    hg.addColorStop(1, rgba(sky[2], 0));
    c.fillStyle = hg;
    c.fillRect(0, 0, W, H);

    this.hits = [];
    this.segments = [];
    this.named = [];
    let labelsMoving = false;
    if (scene) {
      const shown = scene.systems.map((system, i) => onScreen(frame, system) && (!this.plain || i === state.system));
      for (let i = 0; i < scene.systems.length; i++) if (shown[i]) this.drawGraticule(c, frame, scene.systems[i]!, this.years[i]!);
      const presence = scene.systems.map((_, i) => presenceOf(i, state, frame));
      const dimOf = (i: number) =>
        (state.related ? (state.related.has(i) ? 1 : 0.3) : state.highlight ? (state.highlight.has(i) ? 1 : 0.22) : 1) *
        presence[scene.stars[i]!.system]!;
      if (!frame.overview && !this.plain) this.drawAtlas(c, frame, scene, state, z);
      const { web, kin } = linksToDraw(scene, this.links, state, focus);
      if (web && this.web > 0.01) this.drawWeb(c, frame, scene, state, web, z, this.web * (state.related ? 0.75 : 1));
      if (kin) this.drawLines(c, frame, scene, state, kin, focus, z, shown);
      const markers = this.drawBridges(c, frame, scene, state, focus, z);
      this.drawStars(c, frame, scene, state, focus, z, dimOf, shown);
      const placement = this.place(c, frame, scene, state, focus, z, shown, markers);
      labelsMoving = this.easeLabels(frame, scene, focus, placement);
      this.drawLabels(c, frame, focus, dimOf);
      this.drawMarkers(c, scene, markers, placement);
      const strays = markers.some(({ bridge }) => markerMoved(this.placement, placement, bridge));
      this.placement = placement;
      labelsMoving ||= strays;
      if (frame.overview) this.drawClusters(c, frame, scene, state);
    }

    const gh = horizonHeight(H);
    if (this.fade < 1) {
      c.globalAlpha = 1 - this.fade;
      c.drawImage(this.horizonImage(this.from, W, gh), 0, H - gh, W, gh);
    }
    c.globalAlpha = this.fade;
    c.drawImage(this.horizonImage(this.to, W, gh), 0, H - gh, W, gh);
    c.globalAlpha = 1;
    const vg = c.createRadialGradient(W / 2, H * 0.45, Math.min(W, H) * 0.45, W / 2, H * 0.45, Math.max(W, H) * 0.85);
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(1, 'rgba(0,0,0,.55)');
    c.fillStyle = vg;
    c.fillRect(0, 0, W, H);
    return moving || labelsMoving;
  }

  private horizonImage(key: Backdrop, w: number, h: number): HTMLCanvasElement {
    let image = this.horizon.get(key);
    if (!image) {
      image = document.createElement('canvas');
      image.width = Math.max(1, Math.round(w * this.dpr));
      image.height = Math.max(1, Math.round(h * this.dpr));
      const x = image.getContext('2d')!;
      x.scale(this.dpr, this.dpr);
      drawBackdrop(x, key, 0, h, w, h, '#030409', true);
      this.horizon.set(key, image);
    }
    return image;
  }

  /** Faint background stars, which step aside from the family's. */
  private drawField(c: CanvasRenderingContext2D, ox: number, oy: number, W: number, H: number, z: number, screen: Float64Array, n: number): void {
    const clear = 30 * z;
    const near = 10 * z;
    const cells = new Map<number, number[]>();
    const key = (x: number, y: number) => Math.floor(x / clear) * 65536 + Math.floor(y / clear);
    for (let i = 0; i < n; i++) {
      const sx = screen[2 * i]!;
      const sy = screen[2 * i + 1]!;
      if (sx < -clear || sy < -clear || sx > W + clear || sy > H + clear) continue;
      const k = key(sx, sy);
      const cell = cells.get(k);
      if (cell) cell.push(i);
      else cells.set(k, [i]);
    }
    const edge = this.plain ? PLAIN_EDGE : 0;
    for (const f of this.field) {
      const x = ox + f.x * W;
      const y = oy + f.y * H;
      if (x < edge || y < edge || x > W - edge || y > H - edge) continue;
      let m = clear * clear;
      const cx = Math.floor(x / clear);
      const cy = Math.floor(y / clear);
      for (let dx = -1; dx <= 1; dx++)
        for (let dy = -1; dy <= 1; dy++)
          for (const j of cells.get((cx + dx) * 65536 + cy + dy) ?? []) {
            const ex = screen[2 * j]! - x;
            const ey = screen[2 * j + 1]! - y;
            m = Math.min(m, ex * ex + ey * ey);
          }
      const fade = m >= clear * clear ? 1 : Math.max(0, (Math.sqrt(m) - near) / (clear - near));
      if (fade <= 0.02) continue;
      c.fillStyle = `rgba(${f.c},${f.a * fade})`;
      c.fillRect(x, y, f.s, f.s);
    }
  }

  private drawGraticule(c: CanvasRenderingContext2D, frame: Frame, system: SceneSystem, years: readonly number[]): void {
    const { scale, offset } = system;
    const cam = frame.camera;
    const X = (x: number) => cam.toScreenX(x + offset.x);
    const Y = (y: number) => cam.toScreenY(y + offset.y);
    const k = cam.current.k;
    c.save();
    c.font = `10px ${SANS}`;
    c.textBaseline = 'middle';
    const a = this.grid.plani;
    if (a > 0.02) {
      c.textAlign = 'center';
      for (const year of years) {
        const r = planiRadius(scale, year) * k;
        c.setLineDash([1, 7]);
        c.strokeStyle = `rgba(236,230,214,${0.09 * a})`;
        c.beginPath();
        c.arc(X(0), Y(0), r, 0, Math.PI * 2);
        c.stroke();
        c.fillStyle = `rgba(236,230,214,${0.34 * a})`;
        c.fillText(String(year), X(0), Y(0) + r + 9);
      }
      c.setLineDash([]);
      const R = (planiRadius(scale, scale.minYear) + 70) * k;
      c.strokeStyle = `rgba(236,230,214,${0.16 * a})`;
      c.beginPath();
      c.arc(X(0), Y(0), R, 0, Math.PI * 2);
      c.stroke();
      c.beginPath();
      c.arc(X(0), Y(0), R + 7 * k, 0, Math.PI * 2);
      c.stroke();
      for (let i = 0; i < 120; i++) {
        const t = (i / 120) * Math.PI * 2;
        const l = i % 10 ? 4 : 9;
        c.beginPath();
        c.moveTo(X(0) + Math.cos(t) * R, Y(0) + Math.sin(t) * R);
        c.lineTo(X(0) + Math.cos(t) * (R - l * k), Y(0) + Math.sin(t) * (R - l * k));
        c.stroke();
      }
    }
    c.restore();
  }

  /** Family-line names of the system being visited, set faintly among their stars, like an atlas. */
  private drawAtlas(c: CanvasRenderingContext2D, frame: Frame, scene: SkyScene, state: SkyState, z: number): void {
    const zr = frame.camera.zoom;
    const boxes: Box[] = [];
    c.save();
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    for (const { label, members } of scene.atlas) {
      if (scene.stars[members[0]!]!.system !== state.system) continue;
      let x = 0;
      let y = 0;
      for (const i of members) {
        x += frame.screen[2 * i]!;
        y += frame.screen[2 * i + 1]!;
      }
      x /= members.length;
      y /= members.length;
      const size = Math.min(24, 11 + members.length * 1.1) * Math.max(0.8, Math.min(1.5, zr));
      c.font = `italic ${size}px ${SERIF}`;
      c.letterSpacing = `${size * 0.42}px`;
      const text = label.toUpperCase();
      const ly = y + (state.mode === 'dome' ? -22 : 18) * z;
      const w = c.measureText(text).width;
      const box = { x: x - w / 2, y: ly - size * 0.6, w, h: size * 1.2 };
      if (overlaps(box, boxes)) continue;
      boxes.push(box);
      const first = scene.stars[members[0]!]!;
      const color = state.hue === 'lineage' ? lineageColor(first) : ([236, 230, 214] as const);
      c.fillStyle = rgba(color, state.related ? 0.06 : 0.14);
      c.fillText(text, x, ly);
    }
    c.letterSpacing = '0px';
    c.restore();
  }

  /** The chosen star's links, brighter where they touch it and gold along the path to "you". */
  private drawLines(c: CanvasRenderingContext2D, frame: Frame, scene: SkyScene, state: SkyState, kin: Links, focus: number, z: number, shown: boolean[]): void {
    const path = state.path;
    const gap = this.gapOf(scene, z);
    const here = (star: number) => shown[scene.stars[star]!.system]!;
    c.save();
    c.lineCap = 'round';
    for (const t of kin.ties) {
      const tie = scene.ties[t]!;
      if (!here(tie.a)) continue;
      const curve = tieCurve(frame, scene, state, tie, z, gap);
      if (!curve) continue;
      const hot = focus === tie.a || focus === tie.b;
      c.setLineDash(tie.kind === 'engaged' ? [2, 4] : []);
      c.strokeStyle = rgba(TIE_COLOR, hot ? 0.95 : 0.45);
      c.lineWidth = hot ? 1.4 : 0.9;
      c.beginPath();
      traceCurve(c, curve);
      c.stroke();
    }
    for (const p of kin.parents) {
      const line = scene.parents[p]!;
      if (!here(line.child)) continue;
      const seg = this.descent(frame.screen, line.child, line.parent, gap, state.mode);
      if (!seg) continue;
      const on = path !== null && path.has(line.child) && path.has(line.parent);
      const base = line.evidence === 'record' ? 0.5 : line.evidence ? 0.42 : 0.4;
      c.setLineDash(DASH[line.evidence ?? 'record']!);
      c.strokeStyle = on ? `rgba(243,201,105,0.95)` : rgba(PARENT_COLOR, base);
      c.lineWidth = on ? 1.35 : 0.8;
      c.beginPath();
      traceSegment(c, seg);
      c.stroke();
    }
    c.setLineDash(CARE_DASH);
    c.strokeStyle = rgba(CARE_COLOR, 0.85);
    c.lineWidth = 1.1;
    for (const k of kin.cares) {
      const care = scene.cares[k]!;
      const seg = segment(frame.screen, care.ward, care.carer, gap);
      if (!seg) continue;
      c.beginPath();
      traceSegment(c, seg);
      c.stroke();
    }
    c.restore();
  }

  /**
   * Every link of the system being visited, faintly, in one path per line style. Links
   * wholly off screen are skipped.
   */
  private drawWeb(c: CanvasRenderingContext2D, frame: Frame, scene: SkyScene, state: SkyState, web: Links, z: number, alpha: number): void {
    const { width: W, height: H } = frame;
    const gap = this.gapOf(scene, z);
    const paths = new Map<string, { dash: number[]; color: Rgb; level: number; path: Path2D }>();
    const pathFor = (key: string, dash: number[], color: Rgb, level: number) => {
      let entry = paths.get(key);
      if (!entry) paths.set(key, (entry = { dash, color, level, path: new Path2D() }));
      return entry.path;
    };
    for (const p of web.parents) {
      const line = scene.parents[p]!;
      const seg = this.descent(frame.screen, line.child, line.parent, gap, state.mode);
      if (!seg || outside(seg, W, H)) continue;
      const dash = DASH[line.evidence ?? 'record']!;
      traceSegment(pathFor(`parent:${dash.join()}`, dash, PARENT_COLOR, 0.15), seg);
    }
    for (const t of web.ties) {
      const tie = scene.ties[t]!;
      const curve = tieCurve(frame, scene, state, tie, z, gap);
      if (!curve || outside(curve, W, H)) continue;
      const engaged = tie.kind === 'engaged';
      traceCurve(pathFor(`tie:${engaged}`, engaged ? [2, 4] : [], TIE_COLOR, 0.17), curve);
    }
    for (const k of web.cares) {
      const care = scene.cares[k]!;
      const seg = segment(frame.screen, care.ward, care.carer, gap);
      if (!seg || outside(seg, W, H)) continue;
      traceSegment(pathFor('care', CARE_DASH, CARE_COLOR, 0.2), seg);
    }
    c.save();
    c.lineCap = 'round';
    c.lineWidth = 0.7;
    for (const { dash, color, level, path } of paths.values()) {
      c.setLineDash(dash);
      c.strokeStyle = rgba(color, level * alpha);
      c.stroke(path);
    }
    c.restore();
  }

  /**
   * A parent's link to a child: straight between the two stars, or in the tree, once it has
   * settled, down from the parent, across, and down to the child.
   */
  private descent(screen: Float64Array, child: number, parent: number, gap: (i: number) => number, mode: Mode): number[] | null {
    if (mode !== 'tree' || this.grid.tree < 0.98) return segment(screen, child, parent, gap);
    return elbow(screen, child, parent, gap) ?? segment(screen, child, parent, gap);
  }

  /** How far from a star's centre its links stop, in screen pixels. */
  private gapOf(scene: SkyScene, z: number): (i: number) => number {
    return (i) => {
      const star = scene.stars[i]!;
      return (star.placeholder ? 9 * z : CORE[star.living ? LIVING_LEVEL : star.light]! * z + 3) + 1;
    };
  }

  /**
   * Links that leave the system being visited, drawn toward the system they reach, brighter
   * when one of the two people is in focus. Returns where each leaves the view.
   */
  private drawBridges(c: CanvasRenderingContext2D, frame: Frame, scene: SkyScene, state: SkyState, focus: number, z: number): Marker[] {
    const markers: Marker[] = [];
    if (scene.systems.length < 2 || this.plain || frame.overview || frame.travel) return markers;
    const { screen: s } = frame;
    const view = viewBox(frame);
    const inside = (x: number, y: number) => x >= view.x0 && x <= view.x1 && y >= view.y0 && y <= view.y1;
    c.save();
    c.lineCap = 'round';
    scene.bridges.forEach((bridge, index) => {
      const hot = focus === bridge.a || focus === bridge.b;
      const aHere = scene.stars[bridge.a]!.system === state.system;
      const near = hot ? focus : aHere ? bridge.a : bridge.b;
      const far = near === bridge.a ? bridge.b : bridge.a;
      if (!hot && scene.stars[near]!.system !== state.system) return;
      const nx = s[2 * near]!;
      const ny = s[2 * near + 1]!;
      if (!hot && !inside(nx, ny)) return;
      const fx = s[2 * far]!;
      const fy = s[2 * far + 1]!;
      const L = Math.hypot(fx - nx, fy - ny);
      if (L < 8) return;
      const ux = (fx - nx) / L;
      const uy = (fy - ny) / L;
      const exit = inside(nx, ny) && !inside(fx, fy) ? leave(nx, ny, ux, uy, view) : L;
      const color = LINK_COLOR[bridge.kind];
      const start = 4 * z + 3;
      c.setLineDash(bridge.kind === 'care' ? CARE_DASH : bridge.kind === 'tie' ? [] : [5, 4]);
      c.strokeStyle = rgba(color, hot ? 0.45 : 0.14);
      c.lineWidth = hot ? 1 : 0.8;
      // A link that leaves the view bends to its marker, where that was placed last frame. `draw` asks for another when it moves.
      const flag = exit < L ? this.placement?.markers.get(index)?.box : undefined;
      let ex = nx + ux * Math.min(L, exit);
      let ey = ny + uy * Math.min(L, exit);
      c.beginPath();
      c.moveTo(nx + ux * start, ny + uy * start);
      if (flag) {
        ex = Math.min(flag.x + flag.w - 14, Math.max(flag.x + 14, nx));
        ey = ny < flag.y ? flag.y : flag.y + flag.h;
        const reach = Math.hypot(ex - nx, ey - ny) * 0.45;
        c.quadraticCurveTo(nx + ux * reach, ny + uy * reach, ex, ey);
      } else c.lineTo(ex, ey);
      c.stroke();
      this.segments.push({ x1: nx, y1: ny, x2: ex, y2: ey, bridge: index });
      if (exit < L) markers.push({ bridge: index, hot, x: nx + ux * exit, y: ny + uy * exit, ux, uy, near, far });
    });
    c.restore();
    return markers;
  }

  /** The text of a link's marker: the person at the far end and their system. */
  private markerText(scene: SkyScene, m: Marker): string {
    const star = scene.stars[m.far]!;
    return `${star.label} · ${scene.systems[star.system]!.title}`;
  }

  /** A label where each link leaves the view, naming the person at the far end and their system, if it was placed. */
  private drawMarkers(c: CanvasRenderingContext2D, scene: SkyScene, markers: Marker[], placement: Placement): void {
    c.save();
    c.font = MARKER_FONT;
    c.textBaseline = 'middle';
    c.textAlign = 'left';
    for (const m of markers) {
      const box = placement.markers.get(m.bridge)?.box;
      if (!box) continue;
      this.hits.push({ box, target: { bridge: m.bridge } });
      const a = m.hot ? 1 : 0.62;
      const h = box.h;
      c.fillStyle = `rgba(8,10,18,${0.86 * a})`;
      c.strokeStyle = rgba(LINK_COLOR[scene.bridges[m.bridge]!.kind], 0.7 * a);
      c.lineWidth = 1;
      c.beginPath();
      c.roundRect(box.x, box.y, box.w, h, h / 2);
      c.fill();
      c.stroke();
      c.fillStyle = `rgba(236,230,214,${0.95 * a})`;
      c.fillText(this.markerText(scene, m), box.x + 10, box.y + h / 2 + 0.5);
      const ax = box.x + box.w - 12;
      const ay = box.y + h / 2;
      c.fillStyle = `rgba(243,201,105,${a})`;
      c.beginPath();
      c.moveTo(ax + m.ux * 5, ay + m.uy * 5);
      c.lineTo(ax - m.ux * 3 - m.uy * 4, ay - m.uy * 3 + m.ux * 4);
      c.lineTo(ax - m.ux * 3 + m.uy * 4, ay - m.uy * 3 - m.ux * 4);
      c.closePath();
      c.fill();
    }
    c.restore();
  }

  /** With every system in view: each one's name, large and faint, over its stars. */
  private drawClusters(c: CanvasRenderingContext2D, frame: Frame, scene: SkyScene, state: SkyState): void {
    c.save();
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    const s = frame.screen;
    scene.systems.forEach((system, index) => {
      if (!system.members.length) return;
      let x0 = Infinity;
      let y0 = Infinity;
      let x1 = -Infinity;
      let y1 = -Infinity;
      for (const i of system.members) {
        x0 = Math.min(x0, s[2 * i]!);
        x1 = Math.max(x1, s[2 * i]!);
        y0 = Math.min(y0, s[2 * i + 1]!);
        y1 = Math.max(y1, s[2 * i + 1]!);
      }
      const box = { x: x0 - 24, y: y0 - 24, w: x1 - x0 + 48, h: y1 - y0 + 48 };
      if (box.x > frame.width || box.y > frame.height || box.x + box.w < 0 || box.y + box.h < 0) return;
      const size = Math.max(15, Math.min(30, box.w / 8));
      c.font = `italic ${size}px ${SERIF}`;
      c.letterSpacing = `${size * 0.3}px`;
      const text = system.title.toUpperCase();
      const w = c.measureText(text).width;
      const cx = box.x + box.w / 2;
      const cy = box.y + box.h + size * 0.4;
      c.fillStyle = `rgba(236,230,214,${index === state.system ? 0.5 : 0.36})`;
      c.fillText(text, cx, cy);
      this.hits.push({ box, target: { system: index } });
      this.hits.push({ box: { x: cx - w / 2, y: cy - size * 0.7, w, h: size * 1.4 }, target: { system: index } });
    });
    c.letterSpacing = '0px';
    c.restore();
  }

  private drawStars(
    c: CanvasRenderingContext2D,
    frame: Frame,
    scene: SkyScene,
    state: SkyState,
    focus: number,
    z: number,
    dimOf: (i: number) => number,
    shown: boolean[],
  ): void {
    const { width: W, height: H, screen: s, time: t } = frame;
    c.save();
    c.globalCompositeOperation = 'lighter';
    for (const i of this.visible(scene, shown)) {
      const star = scene.stars[i]!;
      const x = s[2 * i]!;
      const y = s[2 * i + 1]!;
      if (x < -60 || y < -60 || x > W + 60 || y > H + 60) continue;
      const dim = dimOf(i);
      const zz = z * (i === focus ? 1.25 : 1);
      if (star.placeholder) {
        c.globalAlpha = 1;
        c.setLineDash([2.5, 3.5]);
        c.strokeStyle = rgba(PLACEHOLDER_COLOR, 0.5 * dim);
        c.lineWidth = 1;
        c.beginPath();
        c.arc(x, y, 6 * zz, 0, Math.PI * 2);
        c.stroke();
        c.setLineDash([]);
        if (this.plain) continue;
        c.fillStyle = rgba(PLACEHOLDER_COLOR, 0.45 * dim);
        c.font = `italic ${10 * zz}px ${SERIF}`;
        c.textAlign = 'center';
        c.fillText('?', x, y + 3.5 * zz);
        continue;
      }
      const level = star.living ? LIVING_LEVEL : star.light;
      const color = state.hue === 'lineage' ? lineageColor(star) : star.living ? LIVING_COLOR : LIGHT_COLORS[star.light]!;
      const ph = this.phase[i]!;
      const tw = !frame.motion
        ? 1
        : star.living
          ? 1 + Math.sin(t * 0.5 + ph) * 0.04
          : 1 + Math.sin(t * (0.9 + level * 0.2) + ph) * (0.05 + level * 0.028);
      const sprite = this.sprites.get(color, level, !star.living && star.light >= 3);
      const r = sprite.radius * zz * tw;
      c.globalAlpha = dim;
      c.drawImage(sprite.image, x - r, y - r, 2 * r, 2 * r);
      if (star.living) {
        c.globalAlpha = 1;
        c.strokeStyle = rgba(color, 0.35 * dim);
        c.lineWidth = 0.6;
        c.beginPath();
        c.arc(x, y, CORE[level]! * zz + 4 * zz, 0, Math.PI * 2);
        c.stroke();
      }
    }
    c.restore();
  }

  /**
   * Places the names to show and the markers of links leaving the view, in one pass so
   * neither covers the other: the focus and the chosen star first, then the markers, then
   * the focus's relatives, then the rest, brightest first.
   */
  private place(
    c: CanvasRenderingContext2D,
    frame: Frame,
    scene: SkyScene,
    state: SkyState,
    focus: number,
    z: number,
    shown: boolean[],
    markers: Marker[],
  ): Placement {
    const { width: W, height: H, screen: s, insets } = frame;
    const zr = frame.camera.zoom;
    const filtering = state.highlight !== null && focus < 0;
    const wanted = (i: number) => {
      const star = scene.stars[i]!;
      if (!shown[star.system]) return false;
      if (i === state.selected || i === state.hovered) return true;
      if (frame.overview) return false;
      if (star.placeholder) return false;
      if (filtering && state.highlight!.has(i)) return true;
      if (focus >= 0 && state.path?.has(i) && zr > 0.9) return true;
      if (state.names === 'all') return true;
      if (state.names === 'none') return false;
      const L = star.light;
      return L >= 4 || (L >= 3 && zr > 0.95) || ((L >= 2 || star.living) && zr > 1.5) || (L >= 1 && zr > 2.1) || zr > 2.9;
    };
    const forced = (i: number) =>
      i === state.selected || i === state.hovered || (filtering && state.highlight!.has(i)) || (focus >= 0 && state.path?.has(i) === true);
    const rank = (i: number) => (i === focus ? 0 : i === state.selected ? 1 : forced(i) ? 2 : state.related?.has(i) ? 3 : 4);
    const gap = this.gapOf(scene, z);

    this.everyName = state.names === 'all';
    const labels: LabelRequest[] = [];
    for (const i of this.byLight) {
      if (!wanted(i)) continue;
      const x = s[2 * i]!;
      const y = s[2 * i + 1]!;
      if (x < 0 || x > W || y < insets.top || y > H) continue;
      const star = scene.stars[i]!;
      const font = labelFont(star, i === focus);
      const size = labelSize(star, i === focus);
      labels.push({
        kind: 'label',
        star: i,
        x,
        y,
        w: this.measure(c, font, this.textOf(star)) + 6,
        h: size * 1.2,
        off: (star.placeholder ? 8 : CORE[star.living ? LIVING_LEVEL : star.light]!) * z + 4,
        keep: state.names === 'all' || i === focus || i === state.selected,
        optional: !forced(i),
      });
    }
    labels.sort((a, b) => rank(a.star) - rank(b.star));

    const view = viewBox(frame);
    const inside = { x: view.x0, y: view.y0, w: view.x1 - view.x0, h: view.y1 - view.y0 };
    const flags: MarkerRequest[] = markers
      .sort((a, b) => Number(b.hot) - Number(a.hot) || a.bridge - b.bridge)
      .map((m) => {
        const w = this.measure(c, MARKER_FONT, this.markerText(scene, m)) + 30;
        const h = 22;
        // In the bottom corner on the side the link leaves by, clear of the stars; they stack upward.
        const box = { x: m.ux < 0 ? view.x0 : view.x1 - w, y: view.y1 - h, w, h };
        const r = gap(m.near);
        const nx = s[2 * m.near]!;
        const ny = s[2 * m.near + 1]!;
        return {
          kind: 'marker',
          bridge: m.bridge,
          box,
          along: { x: 0, y: -1 },
          inside,
          star: m.near,
          disc: { x: nx - r, y: ny - r, w: 2 * r, h: 2 * r },
          keep: m.hot,
        };
      });

    const first = labels.findIndex((l) => rank(l.star) > 1);
    const split = first < 0 ? labels.length : first;
    return placeLabels([...labels.slice(0, split), ...flags, ...labels.slice(split)], {
      view: { x: insets.left, y: insets.top, w: W - insets.left - insets.right - 6, h: H - insets.top },
      budget: state.names === 'all' ? Infinity : Math.max(24, (W * H) / 24000),
      quietMarkers: QUIET_MARKERS,
      previous: this.placement,
      hold: (star) => this.labels.held(star, frame.time),
      avoid: flags.length ? frame.covered() : [],
    });
  }

  /** Moves each label toward where it was placed. Returns true while any is still moving or fading. */
  private easeLabels(frame: Frame, scene: SkyScene, focus: number, placement: Placement): boolean {
    const s = frame.screen;
    const targets = [...placement.labels].map(([i, { slot, box }]): [number, GlideTarget<StarLabel>] => {
      const star = scene.stars[i]!;
      return [i, { dx: box.x - s[2 * i]!, dy: box.y - s[2 * i + 1]!, slot, data: { w: box.w, h: box.h, text: this.textOf(star), font: labelFont(star, i === focus), bright: star.light >= 3 } }];
    });
    return this.labels.update(targets, frame.time, frame.motion);
  }

  /** Whether every star was named, as of the last placement. */
  private everyName = false;

  private textOf(star: Star): string {
    return this.everyName ? star.briefLabel : star.label;
  }

  private drawLabels(c: CanvasRenderingContext2D, frame: Frame, focus: number, dimOf: (i: number) => number): void {
    const s = frame.screen;
    c.save();
    c.textBaseline = 'middle';
    c.textAlign = 'left';
    for (const [i, { ox, oy, alpha, data: m }] of this.labels.items) {
      const big = i === focus;
      const dim = (dimOf(i) < 1 ? 0.3 : 1) * Math.max(0, alpha);
      const x = s[2 * i]! + ox;
      const y = s[2 * i + 1]! + oy;
      if (alpha >= 0.5) this.named.push([i, { x, y, w: m.w, h: m.h }]);
      c.fillStyle = `rgba(4,5,11,${0.55 * dim})`;
      c.fillRect(x, y, m.w, m.h);
      c.font = m.font;
      c.fillStyle = big ? `rgba(243,201,105,${Math.max(0, alpha)})` : `rgba(236,230,214,${(m.bright ? 0.92 : 0.72) * dim})`;
      c.fillText(m.text, x + 3, y + m.h / 2 + 0.5);
    }
    c.restore();
  }

  /** Indices of the stars in the systems in view. */
  private *visible(scene: SkyScene, shown: boolean[]): Generator<number> {
    for (let k = 0; k < scene.systems.length; k++) if (shown[k]) yield* scene.systems[k]!.members;
  }

  private measure(c: CanvasRenderingContext2D, font: string, text: string): number {
    const key = `${font}|${text}`;
    let w = this.widths.get(key);
    if (w === undefined) {
      c.font = font;
      w = c.measureText(text).width;
      this.widths.set(key, w);
    }
    return w;
  }
}

/** What a star's label is drawn with. */
interface StarLabel {
  w: number;
  h: number;
  text: string;
  font: string;
  bright: boolean;
}

interface Marker {
  bridge: number;
  hot: boolean;
  /** Where the link leaves the view, and its direction there. */
  x: number;
  y: number;
  ux: number;
  uy: number;
  /** The stars at the near and far ends. */
  near: number;
  far: number;
}

/** The part of the canvas the sky is framed in, less a small margin. */
function viewBox(frame: Frame): { x0: number; y0: number; x1: number; y1: number } {
  const { width: W, height: H, insets } = frame;
  return { x0: insets.left + 6, y0: insets.top + 6, x1: W - insets.right - 6, y1: H - insets.bottom - 6 };
}

/** Whether any of a system's box is in view. */
function onScreen(frame: Frame, system: SceneSystem): boolean {
  const cam = frame.camera;
  const b = system.bounds;
  return cam.toScreenX(b.maxX) >= -60 && cam.toScreenX(b.minX) <= frame.width + 60 && cam.toScreenY(b.maxY) >= -60 && cam.toScreenY(b.minY) <= frame.height + 60;
}

/** How brightly a system's stars are drawn: fully for the one being visited, faintly for the rest until approached. */
function presenceOf(system: number, state: SkyState, frame: Frame): number {
  if (frame.overview) return 0.85;
  if (frame.travel && frame.travel.to === system) return 0.4 + 0.6 * Math.pow(frame.travel.progress, 2);
  return system === state.system ? 1 : 0.4;
}

/** How far along a ray from a point inside a box the ray leaves it. */
function leave(x: number, y: number, ux: number, uy: number, box: { x0: number; y0: number; x1: number; y1: number }): number {
  const tx = ux > 0 ? (box.x1 - x) / ux : ux < 0 ? (box.x0 - x) / ux : Infinity;
  const ty = uy > 0 ? (box.y1 - y) / uy : uy < 0 ? (box.y0 - y) / uy : Infinity;
  return Math.max(0, Math.min(tx, ty));
}

function segmentDistance(px: number, py: number, x1: number, y1: number, x2: number, y2: number): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const L2 = dx * dx + dy * dy;
  const t = L2 ? Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / L2)) : 0;
  return Math.hypot(px - x1 - t * dx, py - y1 - t * dy);
}

/**
 * A link from a parent down to a child below it, turning twice: x, y pairs from the parent's
 * end. Null when the child is not far enough below.
 */
function elbow(screen: Float64Array, child: number, parent: number, gap: (i: number) => number): number[] | null {
  const px = screen[2 * parent]!;
  const py = screen[2 * parent + 1]! + gap(parent);
  const cx = screen[2 * child]!;
  const cy = screen[2 * child + 1]! - gap(child);
  if (cy - py < 12) return null;
  if (Math.abs(cx - px) < 1) return [px, py, cx, cy];
  const turn = py + (cy - py) * 0.62;
  return [px, py, px, turn, cx, turn, cx, cy];
}

/** A straight link from star `a` toward star `b`, stopping short of both: x1, y1, x2, y2. Null when too short to draw. */
function segment(screen: Float64Array, a: number, b: number, gap: (i: number) => number): number[] | null {
  const ax = screen[2 * a]!;
  const ay = screen[2 * a + 1]!;
  const dx = screen[2 * b]! - ax;
  const dy = screen[2 * b + 1]! - ay;
  const L = Math.hypot(dx, dy);
  if (L < 8) return null;
  const ux = dx / L;
  const uy = dy / L;
  const g1 = gap(a);
  const g2 = gap(b);
  return [ax + ux * g1, ay + uy * g1, ax + ux * (L - g2), ay + uy * (L - g2)];
}

/**
 * A couple's link, bowed toward the system's centre in the dome and downward otherwise:
 * x1, y1, control x, control y, x2, y2. Null when too short to draw.
 */
function tieCurve(frame: Frame, scene: SkyScene, state: SkyState, tie: TieLine, z: number, gap: (i: number) => number): number[] | null {
  const s = frame.screen;
  const ax = s[2 * tie.a]!;
  const ay = s[2 * tie.a + 1]!;
  const bx = s[2 * tie.b]!;
  const by = s[2 * tie.b + 1]!;
  const dx = bx - ax;
  const dy = by - ay;
  const L = Math.hypot(dx, dy);
  if (L < 10) return null;
  const mx = (ax + bx) / 2;
  const my = (ay + by) / 2;
  const bow = Math.min(26 * z, L * 0.22);
  let nx = 0;
  let ny = 1;
  if (state.mode === 'dome') {
    const offset = scene.systems[scene.stars[tie.a]!.system]!.offset;
    nx = frame.camera.toScreenX(offset.x) - mx;
    ny = frame.camera.toScreenY(offset.y) - my;
    const nl = Math.hypot(nx, ny) || 1;
    nx /= nl;
    ny /= nl;
  }
  const ux = dx / L;
  const uy = dy / L;
  const ga = gap(tie.a) - 1;
  const gb = gap(tie.b) - 1;
  return [ax + ux * ga, ay + uy * ga, mx + nx * bow, my + ny * bow, bx - ux * gb, by - uy * gb];
}

/** Traces a line through x, y pairs. */
function traceSegment(p: CanvasRenderingContext2D | Path2D, points: number[]): void {
  p.moveTo(points[0]!, points[1]!);
  for (let i = 2; i < points.length; i += 2) p.lineTo(points[i]!, points[i + 1]!);
}

function traceCurve(p: CanvasRenderingContext2D | Path2D, [x1, y1, cx, cy, x2, y2]: number[]): void {
  p.moveTo(x1!, y1!);
  p.quadraticCurveTo(cx!, cy!, x2!, y2!);
}

/** Whether every point of a flat x, y list lies beyond the same edge of the canvas. */
function outside(points: number[], W: number, H: number): boolean {
  let left = true;
  let right = true;
  let above = true;
  let below = true;
  for (let i = 0; i < points.length; i += 2) {
    const x = points[i]!;
    const y = points[i + 1]!;
    left &&= x < 0;
    right &&= x > W;
    above &&= y < 0;
    below &&= y > H;
  }
  return left || right || above || below;
}

const labelSize = (star: Star, big: boolean) => (big ? 15 : star.light >= 3 ? 12.5 : 11.5);

const labelFont = (star: Star, big: boolean) => `${star.light >= 3 || big ? '' : 'italic '}${labelSize(star, big)}px ${SERIF}`;

function lineageColor(star: Star): Rgb {
  return star.lineage >= 0 ? LINEAGE_COLORS[star.lineage % LINEAGE_COLORS.length]! : TRUNK_COLOR;
}

/** The widest span of years marked every two centuries; a wider one is marked in proportion. */
const MARKED_SPAN = 20_000;

/** Round years to mark on the date scales: centuries, or half-centuries for a short span. At most about a hundred, whatever the scale. */
export function centuryMarks(scale: TimeScale): number[] {
  const span = scale.maxYear - scale.minYear;
  const step = span < 150 ? 50 : span > 1200 ? 200 * Math.max(1, Math.ceil(span / MARKED_SPAN)) : 100;
  const first = Math.floor(scale.minYear / step) * step;
  const count = Math.floor((Math.min(scale.maxYear + step, scale.ref - 20) - first) / step) + 1;
  return Array.from({ length: count > 0 ? count : 0 }, (_, i) => first + i * step);
}
