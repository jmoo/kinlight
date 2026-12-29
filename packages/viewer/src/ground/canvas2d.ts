import { StreetKind } from '@kinlight/schema';
import { clipCurve, clipLine, clipRing, type Curve, dashRuns, type Run } from '../core/clip.js';
import type { Ground, GroundArea, GroundPlace } from '../core/ground.js';
import { placeName } from '../core/names.js';
import type { OldMap } from '../core/oldmaps.js';
import { kindOf, nameRank } from '../core/places.js';
import { creditsOf, fade, NAME_SCALES, STREET_SCALES, type Streets } from '../core/streets.js';
import { INK as MAP_INK } from '../core/tone.js';
import type { Box } from '../core/world.js';
import { copiesOver, nearestX, type Span, unwrapPath, WORLD, WORLD_SPAN } from '../core/wrap.js';
import { type GlideTarget, Glides, type Rect } from '../sky/labels.js';
import { type Rgb, rgba, SERIF } from '../sky/palette.js';
import { Sprites } from '../sky/sprites.js';
import { drawnSpan, edgeMarkers, markShare, markSize, PIN_LABEL_HEIGHT, pinRadius, placeMarkers, PinNames, riseOf } from './frame.js';
import type { Land, LandArea, LandPath } from './land.js';
import { MarkSprites } from './marks.js';
import { type PlacedName, placeStreetNames, pointAlong, type StreetName } from './names.js';
import type { Scan } from './scans.js';
import type { GroundFrame } from './types.js';

const SEA = 'rgb(5,7,15)';
const LAND = 'rgb(17,22,40)';
const COAST: Rgb = [140, 170, 225];
const INK: Rgb = [236, 230, 214];
const GOLD: Rgb = [243, 201, 105];
const PATH = '#ffe9ae';
const PATH_RGB: Rgb = [255, 233, 174];
const CREAM: Rgb = [255, 246, 218];
/** Behind a mark, so it reads over land, lines and other pins. */
const MARK_GROUND: Rgb = [8, 11, 22];
const HALO = 'rgba(4,5,11,0.88)';
const LABEL_FONT = `12.5px ${SERIF}`;
const CHOSEN_FONT = `14px ${SERIF}`;
const MARKER_FONT = `12px ${SERIF}`;
const AREA_FONT = `italic 11.5px ${SERIF}`;
const MAP_TITLE_FONT = `italic 11.5px ${SERIF}`;
/** Pixels of room a piece of land's name may lose, once shown, before it goes. */
const NAME_SLACK = 8;
/** Web-map zoom steps past its range a base-map name may go, once shown, before it goes. */
const RANK_SLACK = 0.15;
/** Lines are cut this many pixels beyond the canvas, wider than any stroke, so the cut ends never show. */
const MARGIN = 24;
const PATH_DASH = [0.1, 7];
const BORDER_DASH = [4, 3];
const DOTTED = [1.5, 3.5];
const STREET_STYLE: Record<StreetKind, { color: Rgb; alpha: number; width: number; dash?: [on: number, off: number] }> = {
  water: { color: COAST, alpha: 0.5, width: 1.2 },
  track: { color: INK, alpha: 0.2, width: 0.8, dash: [3, 3] },
  minor: { color: INK, alpha: 0.17, width: 0.9 },
  major: { color: INK, alpha: 0.27, width: 1.5 },
};
/** How strongly a place off the chosen person's path shows, as the sky shows a star unrelated to the chosen person. */
const DIM = 0.3;
const STREET_NAME_SIZE = 10.5;
const STREET_HALO: Rgb = [17, 22, 40];

/** The web-map zoom of a scale: 0 shows the world in 256 pixels, each step doubles it. */
const webZoom = (k: number) => Math.log2((k * WORLD) / 256);
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const clamp = (v: number, low: number, high: number) => Math.min(high, Math.max(low, v));
/** How far inside the free part of the map, in CSS pixels, an edge marker points from. */
const EDGE_INSET = 22;

/** What a pin's name is drawn with, and the copy of the world it is in. */
interface PinName {
  place: GroundPlace;
  copy: number;
  /** As the pin's `lit`. */
  lit: number;
  font: string;
  fill: string;
}

/** A name drawn centered on a world point, in a copy of the world. */
interface WorldName {
  wx: number;
  wy: number;
  copy: number;
  text: string;
}

interface AreaName extends WorldName {
  /** As the place's pin's `lit`. */
  lit: number;
}

interface MapName extends WorldName {
  font: string;
  spacing: string;
  fill: string;
}

/** A road's or water's name, centered on a world point and turned along its line. */
interface StreetLabel extends WorldName {
  angle: number;
  water: boolean;
}

/** An edge marker's text and size, and the spot on the edge it is placed from. */
interface EdgeLabel {
  text: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

interface Pin {
  gp: GroundPlace;
  /** The copy of the world it is drawn in. */
  copy: number;
  x: number;
  y: number;
  r: number;
  hot: boolean;
  on: boolean;
  chosen: boolean;
  /** Drawn only to stand for wanted places inside it. */
  quiet: boolean;
  /** How strongly it shows for being on or off the chosen person's path: 1, or `DIM`. */
  lit: number;
  /** How far it has turned from its dot to its mark, from 0 to 1. */
  share: number;
  /** Its mark's size, in whole CSS pixels. */
  size: number;
  /** The radius of its ring, between the dot's and the mark's as it turns. */
  outer: number;
}

/**
 * Draws the ground: sea, land, borders and names, the places' areas, the web of paths, the
 * chosen path, pins and labels, and the stars falling between sky and ground. Every point is
 * turned into screen pixels in doubles before it reaches the canvas. East to west the world
 * repeats, and everything of it is drawn in each copy on screen.
 */
export class GroundRenderer {
  private readonly ctx: CanvasRenderingContext2D;
  private readonly sprites = new Sprites(1);
  private readonly marks = new MarkSprites();
  private land: Land | null = null;
  private width = 0;
  private height = 0;
  private dpr = 1;
  /** The world x at the screen's `ox`, shifted by whole worlds to draw each copy of the world. */
  private cx = 0;
  /** The camera's x, within the world centered on 0. */
  private base = 0;
  /** How many times the camera's x has been carried across the world's east or west edge on this ground, east positive: copy numbers count from it so a copy keeps its number as it is carried. */
  private turns = 0;
  /** The copies of the world that can show, by how many worlds each lies east of the camera's own. */
  private copies: number[] = [0];
  private cy = 0;
  private k = 1;
  private ox = 0;
  private oy = 0;
  /** What of the canvas can be seen, in the coordinates paths are drawn in, with a margin. Nothing is handed to the canvas outside it. */
  private clip: Box = { minX: 0, minY: 0, maxX: 0, maxY: 0 };
  private readonly naming = new PinNames();
  private keys = new Map<string, number>();
  private ground: Ground | null = null;
  /** How far east and west anything is drawn in one copy of the world. */
  private drawn: Span = WORLD_SPAN;
  private pins: { id: string; x: number; y: number; r: number }[] = [];
  private markers: { ids: string[]; box: Rect }[] = [];
  private mapTitles: { key: string; box: Rect }[] = [];
  private widths = new Map<string, number>();
  private nameSpots = new Map<string, number>();
  /** How many times each road's or water's name has appeared or jumped, which tells its fading copies apart. */
  private readonly nameShows = new Map<string, number>();
  private readonly pinNames = new Glides<number, PinName>();
  private readonly areaNames = new Glides<string, AreaName>();
  private readonly mapNames = new Glides<string, MapName>();
  private readonly streetNames = new Glides<string, StreetLabel>();
  private readonly edgeNames = new Glides<string, EdgeLabel>();
  /** Whether a name was still moving or fading in the last frame. */
  private busy = false;
  /** The credits of the streets files the last frame drew lines from. */
  credits: string[] = [];

  constructor(private readonly canvas: HTMLCanvasElement) {
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('no 2d canvas');
    this.ctx = ctx;
  }

  setLand(land: Land): void {
    this.land = land;
  }

  resize(width: number, height: number, dpr: number): void {
    this.width = width;
    this.height = height;
    this.dpr = dpr;
    this.canvas.width = Math.round(width * dpr);
    this.canvas.height = Math.round(height * dpr);
    this.sprites.setDpr(dpr);
    this.marks.setDpr(dpr);
  }

  /** The place whose pin is under a canvas point in the last frame. */
  pinAt(x: number, y: number): string | null {
    let best: string | null = null;
    let bestD = Infinity;
    for (const p of this.pins) {
      const d = Math.hypot(p.x - x, p.y - y);
      if (d < Math.max(12, p.r + 4) && d < bestD) {
        best = p.id;
        bestD = d;
      }
    }
    return best;
  }

  /** The places an edge marker under a canvas point leads to, in the last frame. */
  markerAt(x: number, y: number): string[] | null {
    for (const m of this.markers) if (x >= m.box.x && x <= m.box.x + m.box.w && y >= m.box.y && y <= m.box.y + m.box.h) return m.ids;
    return null;
  }

  /** The old map whose title, beside its outline, is under a canvas point in the last frame. */
  mapAt(x: number, y: number): string | null {
    for (const t of this.mapTitles) if (x >= t.box.x && x <= t.box.x + t.box.w && y >= t.box.y && y <= t.box.y + t.box.h) return t.key;
    return null;
  }

  /** Draws a frame. Returns true while names are still moving or fading, so another frame is wanted. */
  draw(f: GroundFrame): boolean {
    const c = this.ctx;
    const { width: W, height: H } = f;
    if (f.ground !== this.ground) {
      this.ground = f.ground;
      this.drawn = drawnSpan(f.ground);
      this.keys = new Map(f.ground.places.map((p, i) => [p.id, i]));
      this.naming.clear();
      for (const glides of [this.pinNames, this.areaNames, this.mapNames, this.streetNames, this.edgeNames]) glides.clear();
      this.turns = 0;
    } else if (Math.abs(f.camera.current.x - this.base) > WORLD / 2) this.turns += Math.sign(this.base - f.camera.current.x);
    const view = f.camera.current;
    const center = f.camera.centre;
    this.base = view.x;
    this.cx = view.x;
    this.cy = view.y;
    this.k = view.k;
    this.ox = center.x;
    this.oy = center.y;
    this.copies = copiesOver(view.x - center.x / view.k, view.x + (W - center.x) / view.k, this.drawn);

    const u = f.descent;
    const rise = riseOf(u);
    const pinsIn = clamp01((u - 0.62) / 0.3);
    const webIn = clamp01((u - 0.75) / 0.25);
    c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    c.globalAlpha = 1;
    c.clearRect(0, 0, W, H);
    this.credits = [];
    this.busy = false;
    this.pins = [];
    this.markers = [];
    this.mapTitles = [];
    const drop = (1 - rise) * H * 0.42;
    this.clip = { minX: -MARGIN, minY: -MARGIN - drop, maxX: W + MARGIN, maxY: H - drop + MARGIN };

    if (rise > 0.003) {
      c.save();
      c.globalAlpha = rise;
      c.translate(0, drop);
      c.fillStyle = SEA;
      c.fillRect(0, 0, W, H);
      const z = webZoom(this.k);
      const streets = f.streets.filter((file) => this.seen(file.box, MARGIN));
      const close = streets.length ? fade(STREET_SCALES.minor, f.metersPerPixel) : 0;
      if (this.land) this.drawLand(c, this.land, z, close);
      this.drawOldMaps(c, f.oldMaps);
      this.drawMapOutlines(c, f.mapOutlines);
      this.credits = creditsOf(this.drawStreets(c, streets, f.metersPerPixel));
      this.drawAreas(c, f);
      if (f.state.web && webIn > 0) this.drawWeb(c, f, rise * webIn * (f.path.length ? 0.5 : 1));
      if (f.path.length > 1 && webIn > 0) this.drawPath(c, f, rise * webIn);
      c.restore();
      c.save();
      c.translate(0, drop);
      c.globalAlpha = pinsIn;
      const pins = this.drawPins(c, f);
      const taken = this.drawLabels(c, f, pins);
      c.globalAlpha = rise;
      this.drawStreetNames(c, f, streets, taken);
      this.drawMapTitles(c, f, taken);
      if (this.land) this.drawNames(c, f, this.land, z, taken);
      c.restore();
      if (u >= 1) this.drawMarkers(c, f);
      if (u < 1) this.pins = [];
    }
    if (f.falling.length) this.drawFalling(c, f, drop);
    c.globalAlpha = 1;
    return this.busy;
  }

  private X(x: number): number {
    return (x - this.cx) * this.k + this.ox;
  }

  /** A world x in screen pixels in the copy of the world numbered `copy`, as `across` numbers them. */
  private copyX(x: number, copy: number): number {
    return this.X(x + (copy - this.turns) * WORLD);
  }

  /** A world x in screen pixels in the copy of the world nearest the middle of the view. */
  private nearX(x: number): number {
    return this.X(nearestX(x, this.base));
  }

  /** Calls `fn` once for each copy of the world that can show, with `X` and `onScreen` turned to that copy, and the copy's number. */
  private across(fn: (copy: number) => void): void {
    for (const n of this.copies) {
      this.cx = this.base - n * WORLD;
      fn(n + this.turns);
    }
    this.cx = this.base;
  }

  private Y(y: number): number {
    return (y - this.cy) * this.k + this.oy;
  }

  /** World points in screen pixels, and whether all of them lie within the clip. */
  private screen(xy: ArrayLike<number>): { xy: Float64Array; inside: boolean } {
    const out = new Float64Array(xy.length);
    const { minX, minY, maxX, maxY } = this.clip;
    let inside = true;
    for (let i = 0; i < xy.length; i += 2) {
      const x = (out[i] = this.X(xy[i]!));
      const y = (out[i + 1] = this.Y(xy[i + 1]!));
      if (x < minX || x > maxX || y < minY || y > maxY) inside = false;
    }
    return { xy: out, inside };
  }

  /** Adds a ring of world points to the current path, cut to the clip. */
  private ring(c: CanvasRenderingContext2D, xy: ArrayLike<number>): void {
    const s = this.screen(xy);
    const ring = s.inside ? s.xy : clipRing(s.xy, this.clip);
    if (ring.length >= 6) this.trace(c, ring, true);
  }

  /** The runs of a line or ring of world points within the clip, in screen pixels. */
  private runs(xy: ArrayLike<number>, closed: boolean): Run[] {
    const s = this.screen(xy);
    return s.inside && !closed ? [{ xy: Array.from(s.xy), from: 0 }] : clipLine(s.xy, this.clip, closed);
  }

  /** Strokes runs in the current style. With `dash`, each run's dashes begin as far into the pattern as the run lies along its line, so they keep their places as the map moves. */
  private strokeRuns(c: CanvasRenderingContext2D, runs: readonly Run[], dash: readonly number[] = []): void {
    c.setLineDash(dash);
    const period = dash.reduce((a, b) => a + b, 0);
    if (!period) {
      c.beginPath();
      for (const run of runs) this.trace(c, run.xy, false);
      c.stroke();
      return;
    }
    for (const run of runs) {
      c.lineDashOffset = run.from % period;
      c.beginPath();
      this.trace(c, run.xy, false);
      c.stroke();
    }
    c.lineDashOffset = 0;
    c.setLineDash([]);
  }

  private onScreen(box: Box, margin = 0): boolean {
    return this.X(box.maxX) >= -margin && this.X(box.minX) <= this.width + margin && this.Y(box.maxY) >= -margin && this.Y(box.minY) <= this.height + margin;
  }

  /** Whether a world box is on screen in any copy of the world. */
  private seen(box: Box, margin = 0): boolean {
    let any = false;
    this.across(() => (any ||= this.onScreen(box, margin)));
    return any;
  }

  /** Adds a ring or line of screen points to the current path, skipping points under a pixel from the last one kept. */
  private trace(c: CanvasRenderingContext2D, xy: ArrayLike<number>, close: boolean): void {
    const n = xy.length;
    let lx = xy[0]!;
    let ly = xy[1]!;
    c.moveTo(lx, ly);
    for (let i = 2; i < n; i += 2) {
      const x = xy[i]!;
      const y = xy[i + 1]!;
      if (Math.abs(x - lx) + Math.abs(y - ly) < 0.8 && i < n - 2) continue;
      c.lineTo(x, y);
      lx = x;
      ly = y;
    }
    if (close) c.closePath();
  }

  private areas(c: CanvasRenderingContext2D, list: readonly LandArea[]): boolean {
    c.beginPath();
    let any = false;
    this.across(() => {
      for (const a of list) {
        if (!this.onScreen(a.box)) continue;
        for (const ring of a.rings) this.ring(c, ring);
        any = true;
      }
    });
    return any;
  }

  private lines(c: CanvasRenderingContext2D, list: readonly LandPath[], dash?: readonly number[]): void {
    const runs: Run[] = [];
    this.across(() => {
      for (const p of list) if (this.onScreen(p.box)) runs.push(...this.runs(p.xy, false));
    });
    this.strokeRuns(c, runs, dash);
  }

  /** `close`, from 0 to 1, is how far streets close enough to carry local water are showing, which quiets the coarser rivers. */
  private drawLand(c: CanvasRenderingContext2D, land: Land, z: number, close: number): void {
    c.lineJoin = 'round';
    if (this.areas(c, land.land)) {
      c.strokeStyle = rgba(COAST, 0.06);
      c.lineWidth = 7;
      c.stroke();
      c.fillStyle = LAND;
      c.fill('evenodd');
      c.strokeStyle = rgba(INK, 0.3);
      c.lineWidth = 0.9;
      c.stroke();
    }
    if (this.areas(c, land.lakes)) {
      c.fillStyle = SEA;
      c.fill('evenodd');
      c.strokeStyle = rgba(COAST, 0.25);
      c.lineWidth = 0.7;
      c.stroke();
    }
    if (z >= 4.5) {
      c.strokeStyle = rgba(COAST, 0.28 * clamp01(z - 4.5) * (1 - 0.8 * close));
      c.lineWidth = 0.8;
      this.lines(c, land.rivers);
    }
    if (z >= 3.5) {
      c.strokeStyle = rgba(INK, 0.13 * clamp01(z - 3.5));
      c.lineWidth = 0.8;
      this.lines(c, land.regionBorders, DOTTED);
    }
    c.strokeStyle = rgba(INK, 0.2);
    c.lineWidth = 0.9;
    this.lines(c, land.countryBorders, BORDER_DASH);
  }

  /** Adds an old map's outline, in screen pixels, to the current path. */
  private traceMap(c: CanvasRenderingContext2D, map: OldMap): void {
    c.moveTo(this.X(map.corners[0]!), this.Y(map.corners[1]!));
    for (let i = 2; i < 8; i += 2) c.lineTo(this.X(map.corners[i]!), this.Y(map.corners[i + 1]!));
    c.closePath();
  }

  /**
   * Each old map's picture, carried by its fit into the view. A map is clipped to its own outline
   * and kept out from under every map drawn after it, so the one on top shows whole, not blended.
   */
  private drawOldMaps(c: CanvasRenderingContext2D, maps: GroundFrame['oldMaps']): void {
    this.across(() => this.drawOldMapsOnce(c, maps));
  }

  private drawOldMapsOnce(c: CanvasRenderingContext2D, maps: GroundFrame['oldMaps']): void {
    maps.forEach(({ map, scan, alpha }, i) => {
      if (alpha <= 0 || !this.onScreen(map.box)) return;
      c.save();
      for (const above of maps.slice(i + 1)) {
        if (!above.settled || !this.onScreen(above.map.box)) continue;
        c.beginPath();
        c.rect(this.clip.minX, this.clip.minY, this.clip.maxX - this.clip.minX, this.clip.maxY - this.clip.minY);
        this.traceMap(c, above.map);
        c.clip('evenodd');
      }
      c.beginPath();
      this.traceMap(c, map);
      c.clip();
      const level = this.levelOf(map, scan);
      const sx = map.w / level.width;
      const sy = map.h / level.height;
      const [a, b, cc, d, e, f] = map.fit;
      const k = this.k;
      c.transform(k * a * sx, k * b * sx, k * cc * sy, k * d * sy, k * (e - this.cx) + this.ox, k * (f - this.cy) + this.oy);
      c.globalAlpha *= alpha;
      c.drawImage(level, 0, 0);
      c.restore();
    });
  }

  /** The smallest of a scan's sizes that still has a pixel for every pixel of screen it covers. */
  private levelOf(map: OldMap, scan: Scan): Scan['levels'][number] {
    const screenPerPixel = this.k * Math.hypot(map.fit[0], map.fit[1]) * this.dpr;
    const step = Math.floor(Math.log2(1 / Math.max(screenPerPixel, 1e-9)));
    return scan.levels[Math.min(scan.levels.length - 1, Math.max(0, step))]!;
  }

  private drawMapOutlines(c: CanvasRenderingContext2D, outlines: GroundFrame['mapOutlines']): void {
    const alpha = c.globalAlpha;
    c.lineJoin = 'round';
    this.across(() => {
      for (const { map, amount } of outlines) {
        if (!this.onScreen(map.box)) continue;
        c.beginPath();
        this.traceMap(c, map);
        c.globalAlpha = alpha * amount;
        c.fillStyle = rgba(MAP_INK, 0.07);
        c.fill();
        c.strokeStyle = rgba(MAP_INK, 0.7);
        c.lineWidth = 1;
        c.setLineDash([3, 2]);
        c.stroke();
        c.setLineDash([]);
      }
    });
    c.globalAlpha = alpha;
  }

  /** Each outlined old map's title, above its outline or else below it, where nothing of the family's is; choosing it flies to the map. */
  private drawMapTitles(c: CanvasRenderingContext2D, f: GroundFrame, taken: Rect[]): void {
    const alpha = c.globalAlpha;
    c.font = MAP_TITLE_FONT;
    c.textAlign = 'left';
    c.textBaseline = 'middle';
    c.lineJoin = 'round';
    this.across(() => this.drawMapTitlesOnce(c, f, taken, alpha));
    c.globalAlpha = alpha;
  }

  private drawMapTitlesOnce(c: CanvasRenderingContext2D, f: GroundFrame, taken: Rect[], alpha: number): void {
    for (const { map, amount } of f.mapOutlines) {
      if (amount < 0.3) continue;
      const text = map.year === undefined ? map.title : `${map.title}, ${map.year}`;
      const w = this.measure(MAP_TITLE_FONT, text);
      const x = (this.X(map.box.minX) + this.X(map.box.maxX)) / 2 - w / 2;
      const { free } = f;
      const fits = (box: Rect) =>
        box.x >= free.x && box.y >= free.y && box.x + box.w <= free.x + free.w && box.y + box.h <= free.y + free.h && !taken.some((t) => overlap(t, box));
      const y = [this.Y(map.box.minY) - 11, this.Y(map.box.maxY) + 11].find((at) => fits({ x: x - 4, y: at - 9, w: w + 8, h: 18 }));
      if (y === undefined) continue;
      const box = { x: x - 4, y: y - 9, w: w + 8, h: 18 };
      taken.push(box);
      this.mapTitles.push({ key: map.key, box });
      c.globalAlpha = alpha * amount;
      c.strokeStyle = HALO;
      c.lineWidth = 3.5;
      c.strokeText(text, x, y);
      c.fillStyle = rgba(MAP_INK, 0.95);
      c.fillText(text, x, y);
    }
  }

  /** Each kind of line as one stroke, so a road that two files both hold is painted once. Returns the files that had a line drawn. */
  private drawStreets(c: CanvasRenderingContext2D, files: readonly Streets[], metersPerPixel: number): Streets[] {
    const drawn = new Set<Streets>();
    c.lineJoin = 'round';
    c.lineCap = 'round';
    for (const kind of StreetKind.options) {
      const amount = fade(STREET_SCALES[kind], metersPerPixel);
      if (!amount) continue;
      const style = STREET_STYLE[kind];
      c.beginPath();
      this.across(() => {
        for (const file of files) {
          for (const line of file.lines) {
            if (line.kind !== kind || !this.onScreen(line.box, MARGIN)) continue;
            const runs = this.runs(line.xy, false);
            if (!runs.length) continue;
            drawn.add(file);
            for (const piece of style.dash ? dashRuns(runs, ...style.dash) : runs.map((r) => r.xy)) this.trace(c, piece, false);
          }
        }
      });
      c.strokeStyle = rgba(style.color, style.alpha * amount);
      c.lineWidth = style.width;
      c.stroke();
    }
    c.lineCap = 'butt';
    return files.filter((file) => drawn.has(file));
  }

  /** The names of roads and waters along their lines, when close, clear of everything in `taken`. */
  private drawStreetNames(c: CanvasRenderingContext2D, f: GroundFrame, files: readonly Streets[], taken: Rect[]): void {
    const { metersPerPixel, free, time, motion } = f;
    const amount = fade(NAME_SCALES, metersPerPixel);
    if (!amount) {
      this.nameSpots.clear();
      this.nameShows.clear();
      this.streetNames.clear();
      return;
    }
    const font = (water: boolean) => `${water ? 'italic ' : ''}${STREET_NAME_SIZE}px ${SERIF}`;
    const options = { free, taken, width: (line: StreetName) => this.measure(font(line.water), line.text), height: STREET_NAME_SIZE + 3, previous: this.nameSpots };
    const placed: (PlacedName<StreetName> & { copy: number })[] = [];
    this.across((copy) => {
      const transform = { k: this.k, tx: this.ox - this.cx * this.k, ty: this.oy - this.cy * this.k };
      for (const name of placeStreetNames(files, metersPerPixel, transform, options)) placed.push({ ...name, copy });
    });
    // A name that appears, or jumps to another spot, fades in there while any old one fades out.
    const targets = placed.map(({ line, at, angle, copy }): [string, GlideTarget<StreetLabel>] => {
      const was = this.nameSpots.get(line.key);
      if (was === undefined || Math.abs(was - at) * this.k > 4) this.nameShows.set(line.key, (this.nameShows.get(line.key) ?? 0) + 1);
      const [wx, wy] = pointAlong(line, at);
      return [`${line.key}#${this.nameShows.get(line.key)}@${copy}`, { dx: 0, dy: 0, slot: 0, data: { wx, wy, copy, angle, text: line.text, water: line.water } }];
    });
    this.nameSpots = new Map(placed.map((p) => [p.line.key, p.at]));
    this.busy = this.streetNames.update(targets, time, motion) || this.busy;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.lineJoin = 'round';
    c.lineWidth = 3;
    for (const { alpha, data: n } of this.streetNames.items.values()) {
      c.save();
      c.translate(this.copyX(n.wx, n.copy), this.Y(n.wy));
      c.rotate(n.angle);
      c.font = font(n.water);
      c.strokeStyle = rgba(STREET_HALO, 0.85 * amount * alpha);
      c.strokeText(n.text, 0, 0);
      c.fillStyle = n.water ? rgba(COAST, 0.72 * amount * alpha) : rgba(INK, 0.58 * amount * alpha);
      c.fillText(n.text, 0, 0);
      c.restore();
    }
    c.textAlign = 'left';
  }

  private traceArea(c: CanvasRenderingContext2D, area: GroundArea): void {
    c.beginPath();
    for (const ring of area.rings) this.ring(c, ring);
  }

  /** How strongly a place drawn for itself or a stand-in shows for being on or off the chosen person's path: 1, or `DIM`. */
  private litOf(f: GroundFrame, id: string): number {
    return !f.lit || f.lit.has(id) || (f.state.chosen !== null && f.standIn(f.state.chosen) === id) ? 1 : DIM;
  }

  private drawAreas(c: CanvasRenderingContext2D, f: GroundFrame): void {
    const hot = new Set([f.state.chosen, f.hovered].filter((id): id is string => id !== null).map((id) => f.standIn(id)));
    this.across(() => {
      for (const id of f.shown) {
        const gp = f.ground.byId.get(id)!;
        if (!gp.areas.length || !f.wanted.has(id) || !this.onScreen(gp.level)) continue;
        const lit = hot.has(id);
        const strength = this.litOf(f, id);
        for (const area of gp.areas) {
          this.traceArea(c, area);
          if (area.approximate) {
            c.fillStyle = rgba(GOLD, (lit ? 0.1 : 0.05) * strength);
            c.fill('evenodd');
            c.lineCap = 'round';
            c.strokeStyle = rgba(GOLD, (lit ? 0.9 : 0.6) * strength);
            c.lineWidth = lit ? 1.8 : 1.3;
            this.strokeRuns(
              c,
              area.rings.flatMap((ring) => this.runs(ring, true)),
              DOTTED,
            );
            c.lineCap = 'butt';
          } else {
            c.fillStyle = rgba(GOLD, (lit ? 0.2 : 0.12) * strength);
            c.fill('evenodd');
            c.strokeStyle = rgba(GOLD, (lit ? 0.95 : 0.7) * strength);
            c.lineWidth = lit ? 2 : 1.3;
            c.stroke();
          }
        }
      }
    });
  }

  /** The leg from `a` to `b` in screen pixels, ending at world x `bx` (by default the shorter way around the world), bowed the same way whichever end it is drawn from. */
  private bow(a: GroundPlace, b: GroundPlace, bx = nearestX(b.x, a.x)): Curve {
    const x0 = this.X(a.x);
    const y0 = this.Y(a.y);
    const x2 = this.X(bx);
    const y2 = this.Y(b.y);
    const bend = a.id < b.id ? 0.14 : -0.14;
    return { x0, y0, x1: (x0 + x2) / 2 - (y2 - y0) * bend, y1: (y0 + y2) / 2 + (x2 - x0) * bend, x2, y2 };
  }

  private drawWeb(c: CanvasRenderingContext2D, f: GroundFrame, alpha: number): void {
    c.strokeStyle = rgba(GOLD, 1);
    this.across(() => {
      for (const leg of f.web) {
        const runs = clipCurve(this.bow(f.ground.byId.get(leg.a)!, f.ground.byId.get(leg.b)!), this.clip);
        if (!runs.length) continue;
        c.globalAlpha = alpha * Math.min(0.42, 0.1 + 0.05 * leg.count);
        c.lineWidth = 1 + 0.45 * Math.log2(leg.count);
        this.strokeRuns(c, runs);
      }
    });
    c.globalAlpha = 1;
  }

  private drawPath(c: CanvasRenderingContext2D, f: GroundFrame, alpha: number): void {
    c.globalAlpha = alpha;
    c.strokeStyle = PATH;
    c.lineWidth = 3;
    c.lineCap = 'round';
    const places = f.path.map((id) => f.ground.byId.get(id)!);
    const xs = unwrapPath(places.map((p) => p.x));
    this.across(() => {
      for (let i = 1; i < places.length; i++) {
        const a = places[i - 1]!;
        this.strokeRuns(c, clipCurve(this.bow(a, places[i]!, a.x + xs[i]! - xs[i - 1]!), this.clip), PATH_DASH);
      }
    });
    c.lineCap = 'butt';
    c.globalAlpha = 1;
  }

  /**
   * Each pin is a dot sized by lives that turns into its kind's mark as the map comes close to the
   * place's level; the chosen and hovered pins show their mark at once. A pin standing only for
   * places inside it stays a faint dot. Glows go down first, then dots, then marks, so a place on
   * or beside another's point never washes out its mark.
   */
  private drawPins(c: CanvasRenderingContext2D, f: GroundFrame): Pin[] {
    const chosen = f.state.chosen ? f.standIn(f.state.chosen) : null;
    const hovered = f.hovered ? f.standIn(f.hovered) : null;
    const on = new Set(f.path);
    const out: Pin[] = [];
    this.across((copy) => {
      for (const id of f.shown) {
        const gp = f.ground.byId.get(id)!;
        const x = this.X(gp.x);
        const y = this.Y(gp.y);
        if (x < -30 || y < -30 || x > this.width + 30 || y > this.height + 30) continue;
        const r = pinRadius(gp.people.length);
        const hot = id === hovered;
        const isChosen = id === chosen;
        const quiet = !f.wanted.has(id);
        const across = Math.max(gp.level.maxX - gp.level.minX, gp.level.maxY - gp.level.minY) * this.k;
        const share = quiet || kindOf(gp.place) === 'other' ? 0 : isChosen || hot ? 1 : markShare(across);
        const size = markSize(r);
        const lit = this.litOf(f, id);
        out.push({ gp, copy, x, y, r, hot, on: on.has(id), chosen: isChosen, quiet, lit, share, size, outer: r + Math.max(0, size / 2 + 2 - r) * share });
      }
    });
    const alpha = c.globalAlpha;
    const glow = this.sprites.get(GOLD, 3, false);
    const dim = (p: Pin) => (p.quiet ? 0.5 : 1) * p.lit;
    for (const p of out) {
      const s = (p.r / 3.1) * 0.9;
      c.globalAlpha = alpha * dim(p) * (p.gp.people.length ? 0.9 : 0.5);
      c.drawImage(glow.image, p.x - glow.radius * s, p.y - glow.radius * s, glow.radius * 2 * s, glow.radius * 2 * s);
    }
    for (const p of out) {
      if (p.share >= 1) continue;
      c.globalAlpha = alpha * dim(p) * (1 - p.share);
      c.beginPath();
      c.arc(p.x, p.y, p.outer, 0, Math.PI * 2);
      c.fillStyle = rgba(GOLD, p.gp.people.length ? 0.26 : 0.1);
      c.fill();
      c.strokeStyle = rgba(GOLD, 0.85);
      c.lineWidth = 1;
      c.stroke();
      c.fillStyle = '#fff6da';
      c.beginPath();
      c.arc(p.x, p.y, Math.max(1.5, p.r * 0.22), 0, Math.PI * 2);
      c.fill();
    }
    for (const p of out) {
      if (p.share <= 0) continue;
      c.globalAlpha = alpha * p.lit * p.share;
      c.beginPath();
      c.arc(p.x, p.y, p.outer, 0, Math.PI * 2);
      c.fillStyle = rgba(MARK_GROUND, 0.85);
      c.fill();
      c.strokeStyle = rgba(GOLD, 0.85);
      c.lineWidth = 1;
      c.stroke();
      const image = this.marks.get(kindOf(p.gp.place), p.size, p.chosen || p.hot ? CREAM : p.on ? PATH_RGB : GOLD);
      const side = image.width / this.dpr;
      c.drawImage(image, Math.round((p.x - side / 2) * this.dpr) / this.dpr, Math.round((p.y - side / 2) * this.dpr) / this.dpr, side, side);
    }
    for (const p of out) {
      if (f.holding.has(p.gp.id)) {
        const m = p.outer + 4.5;
        c.globalAlpha = alpha * dim(p);
        c.strokeStyle = rgba(GOLD, p.hot ? 1 : 0.75);
        c.lineWidth = p.hot ? 1.6 : 1;
        c.strokeRect(p.x - m, p.y - m, 2 * m, 2 * m);
      }
      if (p.hot || p.chosen || p.on) {
        c.globalAlpha = alpha * p.lit;
        c.strokeStyle = p.chosen || p.hot ? rgba(GOLD, 1) : PATH;
        c.lineWidth = p.chosen ? 2 : 1.4;
        c.beginPath();
        c.arc(p.x, p.y, p.outer + 4, 0, Math.PI * 2);
        c.stroke();
      }
      this.pins.push({ id: p.gp.id, x: p.x, y: p.y, r: p.outer });
    }
    c.globalAlpha = alpha;
    return out;
  }

  private measure(font: string, text: string): number {
    const key = `${font}|${text}`;
    let w = this.widths.get(key);
    if (w === undefined) {
      this.ctx.font = font;
      w = this.ctx.measureText(text).width;
      this.widths.set(key, w);
    }
    return w;
  }

  /** Places the pins' labels, the chosen, hovered and path places always, then by rank. Returns the screen taken. */
  private drawLabels(c: CanvasRenderingContext2D, f: GroundFrame, pins: Pin[]): Rect[] {
    const must = (p: Pin) => p.chosen || p.hot || p.on;
    const fontOf = (p: Pin) => (p.chosen ? CHOSEN_FONT : LABEL_FONT);
    const keyOf = (p: Pin) => this.keys.get(p.gp.id)! + p.copy * this.keys.size;
    const placement = this.naming.place(
      pins.map((p) => ({ key: keyOf(p), x: p.x, y: p.y, r: p.r, w: this.measure(fontOf(p), placeName(p.gp.place, 'map')) + 4, rank: nameRank(p.gp.people.length, p.gp.place), must: must(p) })),
      f.free,
      f.time,
      (key) => this.pinNames.held(key, f.time),
    );
    const taken: Rect[] = pins.map((p) => ({ x: p.x - p.r, y: p.y - p.r, w: 2 * p.r, h: 2 * p.r }));
    const targets: [number, GlideTarget<PinName>][] = [];
    for (const p of pins) {
      const key = keyOf(p);
      const placed = placement.labels.get(key);
      if (!placed) continue;
      const { slot, box } = placed;
      taken.push(box);
      const fill = p.chosen || p.hot ? rgba(GOLD, 1) : p.on ? PATH : rgba(INK, p.quiet ? 0.5 : 0.92);
      targets.push([key, { dx: box.x - p.x, dy: box.y - p.y, slot, data: { place: p.gp, copy: p.copy, lit: p.lit, font: fontOf(p), fill } }]);
    }
    this.busy = this.pinNames.update(targets, f.time, f.motion) || this.busy;
    const alpha = c.globalAlpha;
    c.textBaseline = 'middle';
    c.textAlign = 'left';
    c.lineJoin = 'round';
    for (const { ox, oy, alpha: shown, data: n } of this.pinNames.items.values()) {
      const x = this.copyX(n.place.x, n.copy) + ox + 2;
      const y = this.Y(n.place.y) + oy + PIN_LABEL_HEIGHT / 2;
      c.globalAlpha = alpha * shown * n.lit;
      c.font = n.font;
      c.strokeStyle = HALO;
      c.lineWidth = 3.5;
      c.strokeText(placeName(n.place.place, 'map'), x, y);
      c.fillStyle = n.fill;
      c.fillText(placeName(n.place.place, 'map'), x, y);
    }
    c.globalAlpha = alpha;
    this.drawAreaNames(c, f, taken);
    return taken;
  }

  /** The names of a place's pieces of land, inside them, when there is room. */
  private drawAreaNames(c: CanvasRenderingContext2D, f: GroundFrame, taken: Rect[]): void {
    c.font = AREA_FONT;
    const targets: [string, GlideTarget<AreaName>][] = [];
    this.across((copy) => {
      for (const id of f.shown) {
        if (!f.wanted.has(id)) continue;
        this.areaNamesOf(f, id, copy, taken, targets);
      }
    });
    this.busy = this.areaNames.update(targets, f.time, f.motion) || this.busy;
    const alpha = c.globalAlpha;
    c.textAlign = 'center';
    c.fillStyle = rgba(GOLD, 0.75);
    for (const { alpha: shown, data: n } of this.areaNames.items.values()) {
      c.globalAlpha = alpha * shown * n.lit;
      c.fillText(n.text, this.copyX(n.wx, n.copy), this.Y(n.wy));
    }
    c.globalAlpha = alpha;
    c.textAlign = 'left';
  }

  /** Adds to `targets` the names of a place's pieces of land that have room, in one copy of the world. */
  private areaNamesOf(f: GroundFrame, id: string, copy: number, taken: Rect[], targets: [string, GlideTarget<AreaName>][]): void {
    const lit = this.litOf(f, id);
    f.ground.byId.get(id)!.areas.forEach((area, i) => {
      if (!area.name) return;
      const key = `${id}|${i}@${copy}`;
      // A name shown last frame stays until it is clearly short of room.
      const slack = this.areaNames.items.get(key)?.placed ? NAME_SLACK : 0;
      const ring = area.rings[0]!;
      let minX = Infinity;
      let minY = Infinity;
      let maxX = -Infinity;
      let maxY = -Infinity;
      for (let j = 0; j < ring.length; j += 2) {
        minX = Math.min(minX, ring[j]!);
        maxX = Math.max(maxX, ring[j]!);
        minY = Math.min(minY, ring[j + 1]!);
        maxY = Math.max(maxY, ring[j + 1]!);
      }
      const w = this.measure(AREA_FONT, area.name);
      const sx = this.X((minX + maxX) / 2);
      const sy = this.Y((minY + maxY) / 2);
      if (this.X(maxX) - this.X(minX) < w + 16 - slack || this.Y(maxY) - this.Y(minY) < 26 - slack) return;
      if (sx < f.free.x || sx > f.free.x + f.free.w || sy < f.free.y || sy > f.free.y + f.free.h) return;
      const box = { x: sx - w / 2, y: sy - 8, w, h: 16 };
      if (taken.some((t) => overlap(t, box))) return;
      taken.push(box);
      targets.push([key, { dx: 0, dy: 0, slot: 0, data: { wx: (minX + maxX) / 2, wy: (minY + maxY) / 2, copy, lit, text: area.name } }]);
    });
  }

  /** The base map's names, quietly, by rank and zoom, where nothing of the family's is. */
  private drawNames(c: CanvasRenderingContext2D, f: GroundFrame, land: Land, z: number, taken: Rect[]): void {
    const { free } = f;
    let budget = 24;
    const targets: [string, GlideTarget<MapName>][] = [];
    this.across((copy) => {
      for (const n of land.names) {
        if (budget <= 0) break;
        const key = `${n.kind}|${n.name}|${n.x}@${copy}`;
        // A name shown last frame stays until the zoom is clearly past its range.
        const slack = this.mapNames.items.get(key)?.placed ? RANK_SLACK : 0;
        if (z < n.rank - 0.4 - slack || z > n.rank + 7 + slack) continue;
        const x = this.X(n.x);
        const y = this.Y(n.y);
        if (x < free.x || x > free.x + free.w || y < free.y || y > free.y + free.h) continue;
        const marine = n.kind === 'marine';
        const size = n.kind === 'region' ? 10 : marine ? 12.5 : 11.5;
        const text = marine ? n.name : n.name.toUpperCase();
        const font = `${marine ? 'italic ' : ''}${size}px ${SERIF}`;
        const spacing = marine ? '1px' : '3px';
        c.font = font;
        c.letterSpacing = spacing;
        const w = c.measureText(text).width;
        const box = { x: x - w / 2 - 4, y: y - size / 2 - 3, w: w + 8, h: size + 6 };
        if (taken.some((t) => overlap(t, box))) continue;
        taken.push(box);
        const fill = marine ? rgba(COAST, 0.42) : rgba(INK, n.kind === 'region' ? 0.2 : 0.3);
        targets.push([key, { dx: 0, dy: 0, slot: 0, data: { wx: n.x, wy: n.y, copy, text, font, spacing, fill } }]);
        budget--;
      }
    });
    this.busy = this.mapNames.update(targets, f.time, f.motion) || this.busy;
    const alpha = c.globalAlpha;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    for (const { alpha: shown, data: n } of this.mapNames.items.values()) {
      c.globalAlpha = alpha * shown;
      c.font = n.font;
      c.letterSpacing = n.spacing;
      c.fillStyle = n.fill;
      c.fillText(n.text, this.copyX(n.wx, n.copy), this.Y(n.wy));
    }
    c.globalAlpha = alpha;
    c.letterSpacing = '0px';
    c.textAlign = 'left';
  }

  private drawMarkers(c: CanvasRenderingContext2D, f: GroundFrame): void {
    const points = [...new Set(f.path.length ? f.path : f.far)].map((id) => {
      const gp = f.ground.byId.get(id)!;
      return { id, x: this.nearX(gp.x), y: this.Y(gp.y) };
    });
    const free = f.free;
    c.font = MARKER_FONT;
    c.textBaseline = 'middle';
    const marks = edgeMarkers(points, free, EDGE_INSET, 80).map((m) => {
      const first = f.ground.byId.get(m.ids[0]!)!.place.name;
      const name = m.ids.length > 1 ? `${first} and ${m.ids.length - 1} more` : first;
      const text = m.dx < 0 ? `← ${name}` : m.dx > 0 ? `${name} →` : m.dy < 0 ? `↑ ${name}` : `↓ ${name}`;
      return { ids: m.ids, text, x: m.x, y: m.y, w: this.measure(MARKER_FONT, text) + 22, h: 26 };
    });
    const boxes = placeMarkers(marks, free, f.keepClear, 6);
    const targets: [string, GlideTarget<EdgeLabel>][] = [];
    for (const [i, m] of marks.entries()) {
      const box = boxes[i];
      if (!box) continue;
      this.markers.push({ ids: m.ids, box });
      targets.push([m.ids.join('\n'), { dx: box.x - m.x, dy: box.y - m.y, slot: 0, data: { text: m.text, x: m.x, y: m.y, w: box.w, h: box.h } }]);
    }
    this.busy = this.edgeNames.update(targets, f.time, f.motion) || this.busy;
    for (const { ox, oy, alpha, data: m } of this.edgeNames.items.values()) {
      const x = m.x + ox;
      const y = m.y + oy;
      c.globalAlpha = alpha;
      c.beginPath();
      c.roundRect(x, y, m.w, m.h, m.h / 2);
      c.fillStyle = 'rgba(8,11,22,0.9)';
      c.fill();
      c.strokeStyle = rgba(GOLD, 0.55);
      c.lineWidth = 1;
      c.stroke();
      c.fillStyle = rgba(GOLD, 1);
      c.fillText(m.text, x + 11, y + m.h / 2 + 0.5);
    }
    c.globalAlpha = 1;
  }

  private drawFalling(c: CanvasRenderingContext2D, f: GroundFrame, drop: number): void {
    const { free } = f;
    for (const { star, progress } of f.falling) {
      if (progress >= 1) continue;
      const gp = f.ground.byId.get(f.standIn(star.place))!;
      const sx = this.nearX(gp.x);
      const sy = this.Y(gp.y);
      // A star whose place is off the map falls toward the edge on the way to it, fading as it goes.
      const away = sx < free.x || sx > free.x + free.w || sy < free.y || sy > free.y + free.h;
      const tx = away ? clamp(sx, free.x + EDGE_INSET, free.x + free.w - EDGE_INSET) : sx;
      const ty = (away ? clamp(sy, free.y + EDGE_INSET, free.y + free.h - EDGE_INSET) : sy) + drop;
      const fade = away ? 1 - progress : 1;
      const p = progress;
      const x = star.x + (tx - star.x) * p;
      const y = star.y + (ty - star.y) * p * p * (1.6 - 0.6 * p);
      const sprite = this.sprites.get(star.color, star.level, false);
      const s = 1 - 0.45 * p;
      c.globalAlpha = 0.95 * fade;
      c.drawImage(sprite.image, x - sprite.radius * s, y - sprite.radius * s, sprite.radius * 2 * s, sprite.radius * 2 * s);
      if (p > 0.02) {
        const q = Math.max(0, p - 0.08);
        c.globalAlpha = 0.18 * Math.sin(Math.PI * p) * fade;
        c.strokeStyle = PATH;
        c.lineWidth = 1;
        c.beginPath();
        c.moveTo(star.x + (tx - star.x) * q, star.y + (ty - star.y) * q * q * (1.6 - 0.6 * q));
        c.lineTo(x, y);
        c.stroke();
      }
    }
    c.globalAlpha = 1;
  }
}

const overlap = (a: Rect, b: Rect) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
