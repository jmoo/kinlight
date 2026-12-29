import { unproject, worldLength } from '../core/geo.js';
import { type Ground, type Leg, pathAt, standIn, webAt } from '../core/ground.js';
import { litPlaces, reaching, visibleAt, wantedPlaces, webAmong } from '../core/kinds.js';
import { mapsAt, type OldMap, oldMapsOf } from '../core/oldmaps.js';
import { type Streets, streetsBeside, type StreetsSite, streetsWanted } from '../core/streets.js';
import type { Box } from '../core/world.js';
import { nearestX, pathBox, WORLD } from '../core/wrap.js';
import { Camera, type Journey, journey, type View } from '../sky/camera.js';
import { DOUBLE_TAP_MS, Gestures, type Point } from '../sky/gestures.js';
import type { Rect } from '../sky/labels.js';
import type { Insets } from '../sky/types.js';
import { GroundRenderer } from './canvas2d.js';
import { containsAround, riseOf, zoomLimits } from './frame.js';
import type { Land } from './land.js';
import type { Scan } from './scans.js';
import type { FallingStar, GroundState } from './types.js';

export interface GroundEvents {
  /** A place was clicked or tapped, or the empty map (null). A double tap on a place also flies to its level. */
  choose(place: string | null): void;
  /** A far place's edge marker was chosen: choose the place and fly to its level, as a link to it would. */
  visit(place: string): void;
  /** While going down or coming up: how far the sky has risen out of view, from 0 to 1. */
  lift(amount: number): void;
  /** The credits of the streets drawn now, each once; empty when none are. */
  credits(credits: readonly string[]): void;
  /** The old maps drawn now, in drawing order, and those among them that overlap one another; both empty when none are. */
  oldMaps(drawn: readonly OldMap[], choices: readonly OldMap[]): void;
  /** An old map's title beside its outline was chosen. */
  pickMap(key: string): void;
}

/** How strongly old maps show and which is drawn over the others. */
export interface MapStyle {
  /** From 0 to 1. */
  strength: number;
  /** The key of the map drawn on top where maps overlap, or null for the latest. */
  picked: string | null;
}

/** Seconds an old map takes to fade in once its picture has arrived. */
const MAP_FADE = 0.45;

/** Far places are marked at the edge only while the map is zoomed in no further than this many times the zoom that frames the home. */
const OVERVIEW = 1.5;

const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

/** What the ground shows at one band of zoom: stand-ins change only where a place is revealed. */
interface Band {
  index: number;
  standIns: Map<string, string>;
  shown: string[];
  holding: Set<string>;
  web: Leg[];
}

/** What the ground shows at any zoom for the kinds turned off, the chosen place and the chosen path. */
interface Wanted {
  places: Set<string>;
  /** The web among them. */
  web: Leg[];
  /** Them and every place they sit within. */
  reach: Set<string>;
  /** The places left lit while a path shows, or null when nothing dims. */
  lit: Set<string> | null;
}

/**
 * Owns the ground's camera and animation loop, turns taps into places, and asks the renderer to
 * draw. Like the sky it draws only while something moves, and nothing at all while paused.
 */
export class GroundView {
  readonly camera = new Camera();
  private readonly renderer: GroundRenderer;
  private ground: Ground | null = null;
  private thresholds: number[] = [];
  private band: Band | null = null;
  private state: GroundState = { chosen: null, path: null, web: true, hidden: new Set() };
  private wanted: Wanted | null = null;
  private hovered: string | null = null;
  private flight: { journey: Journey; start: number } | null = null;
  private trip: { from: number; to: number; start: number; seconds: number; stars: FallingStar[]; done: () => void } | null = null;
  private descent = 1;
  /** A new ground waits for its first frame, when the canvas and the panels have their size, to be shown whole. */
  private unframed = false;
  private frame = 0;
  private lastTick = -1;
  private motion = true;
  private paused = false;
  private clearing: ReturnType<typeof setTimeout> | undefined;
  private covered: () => Rect[] = () => [];
  private sites: StreetsSite[] = [];
  private loadStreets: ((path: string) => Promise<Streets | null>) | null = null;
  /** Every streets file asked for in this visit: null while loading, or when it could not be read. */
  private readonly streets = new Map<string, Streets | null>();
  /** Those files with their lines moved beside this ground's places. */
  private readonly placed = new Map<string, Streets>();
  private credits = '';
  private maps: OldMap[] = [];
  private loadScan: ((map: OldMap) => Promise<Scan | null>) | null = null;
  /** Each picture asked for in this visit, by bundle path: when it arrived, in seconds, and the scan; or null while loading or once it has failed. */
  private readonly scans = new Map<string, { scan: Scan; at: number } | null>();
  private readonly failed = new Set<string>();
  private mapStyle: MapStyle = { strength: 0.7, picked: null };
  private shownMaps = '';
  private readonly cleanup: (() => void)[] = [];

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly events: GroundEvents,
  ) {
    this.renderer = new GroundRenderer(canvas);
    this.camera.onGround = true;
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    this.motion = !reduced.matches;
    const onMotion = () => (this.motion = !reduced.matches);
    reduced.addEventListener('change', onMotion);
    this.cleanup.push(() => reduced.removeEventListener('change', onMotion));

    const observer = new ResizeObserver(() => this.resize());
    observer.observe(canvas);
    this.cleanup.push(() => observer.disconnect());
    const onDpr = () => this.resize();
    addEventListener('resize', onDpr);
    this.cleanup.push(() => removeEventListener('resize', onDpr));

    const gestures = new Gestures(canvas, this.camera, {
      busy: () => this.flight !== null || this.trip !== null,
      fling: () => this.motion,
      change: () => this.invalidate(),
      hover: (point) => this.onHover(point),
      tap: (point) => this.onTap(point),
      doubleTap: (point) => this.onDoubleTap(point),
    });
    this.cleanup.push(() => gestures.destroy());
    this.cleanup.push(() => clearTimeout(this.clearing));
    this.resize();
  }

  setLand(land: Land): void {
    this.renderer.setLand(land);
    this.invalidate();
  }

  /** Shows another ground, at its home, with nothing chosen. */
  setGround(ground: Ground): void {
    if (ground === this.ground) return;
    this.ground = ground;
    this.sites = ground.places.flatMap((p) => (p.place.streets ? [{ streets: p.place.streets, x: p.x, y: p.y }] : []));
    this.placed.clear();
    this.maps = oldMapsOf(ground);
    this.thresholds = [...new Set(ground.places.map((p) => p.reveal).filter((r) => r > 0 && Number.isFinite(r)))].sort((a, b) => a - b);
    this.band = null;
    this.wanted = null;
    this.hovered = null;
    this.state = { ...this.state, chosen: null, path: null };
    this.setLimits();
    this.unframed = true;
    this.invalidate();
  }

  update(patch: Partial<GroundState>): void {
    const was = this.state;
    this.state = { ...was, ...patch };
    if (this.state.chosen !== was.chosen || this.state.path !== was.path || this.state.hidden !== was.hidden) {
      this.wanted = null;
      this.band = null;
    }
    this.invalidate();
  }

  /** Turns streets on with a way to load a file by its bundle path, or off with null. A file is asked for once in a visit, whatever comes of it. */
  setStreets(load: ((path: string) => Promise<Streets | null>) | null): void {
    this.loadStreets = load;
    this.invalidate();
  }

  /** Turns old maps on with a way to load a map's picture, or off with null. A picture is asked for once in a visit, whatever comes of it; each fades in again as maps are turned on. */
  setOldMaps(load: ((map: OldMap) => Promise<Scan | null>) | null): void {
    if (load && !this.loadScan) {
      const now = performance.now() / 1000;
      for (const [src, loaded] of this.scans) if (loaded) this.scans.set(src, { ...loaded, at: now });
    }
    this.loadScan = load;
    this.invalidate();
  }

  setMapStyle(style: MapStyle): void {
    if (style.strength === this.mapStyle.strength && style.picked === this.mapStyle.picked) return;
    this.mapStyle = style;
    this.invalidate();
  }

  /** Flies to the whole of an old map of this ground. */
  showMap(key: string, instant = false): void {
    const map = this.maps.find((m) => m.key === key);
    if (map) this.showBox(map.box, instant);
  }

  /** Sets the room panels leave. The map stays where it is on screen, and the chosen place is kept clear of the panels, in some copy of the world, unless a flight is under way. */
  setInsets(insets: Insets): void {
    const c = this.camera.insets;
    if (c.left === insets.left && c.right === insets.right && c.top === insets.top && c.bottom === insets.bottom) return;
    const before = this.camera.centre;
    this.camera.insets = insets;
    const after = this.camera.centre;
    if (!this.flight) {
      for (const view of [this.camera.current, this.camera.target]) {
        view.x += (after.x - before.x) / view.k;
        view.y += (after.y - before.y) / view.k;
      }
    }
    const gp = this.state.chosen ? this.ground?.byId.get(this.state.chosen) : undefined;
    if (gp && !this.flight) {
      const t = this.camera.target;
      const { width, height } = this.camera;
      const x = nearestX(gp.x, t.x);
      const sy = (gp.y - t.y) * t.k + this.camera.centre.y;
      const m = 30;
      const clear = (cx: number) => {
        const sx = (cx - t.x) * t.k + this.camera.centre.x;
        return sx >= insets.left + m && sx <= width - insets.right - m && sy >= insets.top + m && sy <= height - insets.bottom - m;
      };
      if (![x - WORLD, x, x + WORLD].some(clear)) {
        this.camera.target = { ...t, x, y: gp.y };
        this.camera.velocity = { x: 0, y: 0 };
      }
    }
    this.invalidate();
  }

  /** Sets how to find the parts of the window the interface covers, in client pixels, read when a frame is drawn. */
  keepClear(covered: () => Rect[]): void {
    this.covered = covered;
    this.invalidate();
  }

  showAll(instant = false): void {
    if (this.ground) this.showBox(this.ground.box, instant);
  }

  /** Frames where most of the family is. */
  showHome(instant = false): void {
    if (this.ground) this.showBox(this.ground.home, instant);
  }

  /** Flies to a place's level, in the copy of the world nearest world x `near`: by default the middle of the view. */
  showPlace(id: string, instant = false, near?: number): void {
    const gp = this.ground?.byId.get(id);
    if (gp) this.showBox(gp.level, instant, near);
  }

  /** Frames the levels of the places given, in order, as a path is drawn: each leg the shorter way around the world. */
  showPlaces(ids: readonly string[], instant = false): void {
    const stops = ids.flatMap((id) => {
      const gp = this.ground?.byId.get(id);
      return gp ? [{ x: gp.x, box: gp.level }] : [];
    });
    const box = pathBox(stops);
    if (box) this.showBox(box, instant);
  }

  /** Frames a world box, in the copy of the world nearest world x `near`: by default the middle of the view. */
  showBox(box: Box, instant = false, near = this.camera.current.x): void {
    this.unframed = false;
    this.go({ x: nearestX((box.minX + box.maxX) / 2, near), y: (box.minY + box.maxY) / 2, k: this.fitting(box) }, instant);
  }

  /** The zoom that shows a world box whole within the panels, inside the zoom limits. */
  private fitting(box: Box): number {
    const margin = this.camera.width > 900 ? 60 : 28;
    const { min, max } = this.camera.limits ?? { min: 0, max: Infinity };
    return Math.min(max, Math.max(min, this.camera.zoomToFit(box.minX, box.minY, box.maxX, box.maxY, margin)));
  }

  zoomBy(factor: number): void {
    const c = this.camera.centre;
    this.camera.zoomAt(c.x, c.y, factor);
    this.invalidate();
  }

  /** Goes down from the sky: the stars fall to their places and the map rises under them. Instant under reduced motion. */
  descend(stars: FallingStar[], done: () => void): void {
    this.travel(0, 1, 1.5, stars, done);
  }

  /** Comes back up: the reverse of `descend`. */
  ascend(stars: FallingStar[], done: () => void): void {
    this.travel(1, 0, 1.2, stars, done);
  }

  /** While paused nothing is drawn. */
  pause(paused: boolean): void {
    this.paused = paused;
    if (!paused) this.invalidate();
  }

  destroy(): void {
    cancelAnimationFrame(this.frame);
    for (const f of this.cleanup) f();
  }

  private travel(from: number, to: number, seconds: number, stars: FallingStar[], done: () => void): void {
    this.flight = null;
    if (!this.motion) {
      this.trip = null;
      this.descent = to;
      this.events.lift(riseOf(to));
      this.invalidate();
      done();
      return;
    }
    this.descent = from;
    this.trip = { from, to, start: performance.now(), seconds, stars, done };
    this.invalidate();
  }

  private go(view: View, instant: boolean): void {
    if (instant || !this.motion || this.paused) {
      this.flight = null;
      this.camera.current = { ...view };
      this.camera.target = { ...view };
      this.camera.velocity = { x: 0, y: 0 };
      this.camera.hold();
    } else {
      const from = { ...this.camera.current };
      this.camera.target = { ...from };
      this.camera.velocity = { x: 0, y: 0 };
      this.flight = { journey: journey(from, view, Math.hypot(this.camera.width, this.camera.height)), start: performance.now() };
    }
    this.invalidate();
  }

  private setLimits(): void {
    if (!this.ground || !this.camera.width) return;
    this.camera.limits = zoomLimits(this.ground.box, this.camera.width, this.camera.height);
  }

  private resize(): void {
    const rect = this.canvas.getBoundingClientRect();
    const dpr = Math.min(2, devicePixelRatio || 1);
    if (rect.width === this.camera.width && rect.height === this.camera.height && this.canvas.width === Math.round(rect.width * dpr)) return;
    this.camera.width = rect.width;
    this.camera.height = rect.height;
    this.renderer.resize(rect.width, rect.height, dpr);
    this.setLimits();
    this.invalidate();
  }

  private invalidate(): void {
    if (!this.frame && !this.paused) this.frame = requestAnimationFrame((t) => this.tick(t));
  }

  private wantedOn(ground: Ground): Wanted {
    if (this.wanted) return this.wanted;
    const places = wantedPlaces(ground, this.state);
    this.wanted = { places, web: webAmong(ground, places), reach: reaching(ground, places), lit: litPlaces(ground, this.state.path, this.state.chosen) };
    return this.wanted;
  }

  /** What is drawn at the current zoom, worked out again only when the zoom crosses a place's reveal or what is wanted changes. */
  private bandAt(ground: Ground, k: number): Band {
    let index = 0;
    while (index < this.thresholds.length && this.thresholds[index]! <= k) index++;
    if (this.band?.index === index) return this.band;
    const at = index ? this.thresholds[index - 1]! : 0;
    const wanted = this.wantedOn(ground);
    const standIns = new Map(ground.places.map((p) => [p.id, standIn(ground, p.id, at)]));
    this.band = { index, standIns, ...visibleAt(ground, wanted.places, at), web: webAt(ground, at, wanted.web) };
    return this.band;
  }

  private tick(now: number): void {
    this.frame = 0;
    const dt = this.lastTick < 0 ? 1 / 60 : Math.min(0.1, (now - this.lastTick) / 1000);
    this.lastTick = now;
    const flight = this.flight;
    let progress = 0;
    if (flight) {
      progress = Math.min(1, (now - flight.start) / 1000 / flight.journey.duration);
      this.camera.current = flight.journey.at(progress);
      this.camera.target = { ...this.camera.current };
    }
    let moving = this.camera.step(dt, this.motion ? 7 : 40) || flight !== null;
    const trip = this.trip;
    let t = 1;
    if (trip) {
      t = Math.min(1, (now - trip.start) / 1000 / trip.seconds);
      this.descent = trip.from + (trip.to - trip.from) * t;
      this.events.lift(riseOf(this.descent));
      moving = true;
    }
    if (this.draw(now)) moving = true;
    if (flight && progress >= 1) this.flight = null;
    if (trip && t >= 1) {
      this.trip = null;
      trip.done();
    }
    if (moving) this.invalidate();
    else this.lastTick = -1;
  }

  /** Returns true while the renderer wants another frame. */
  private draw(now: number): boolean {
    const ground = this.ground;
    if (!ground || !this.camera.width) return false;
    if (this.unframed) this.showHome(true);
    const cam = this.camera;
    const band = this.bandAt(ground, cam.current.k);
    const { left, right, top, bottom } = cam.insets;
    const trip = this.trip;
    const path = this.state.path ? pathAt(ground, this.state.path, band.index ? this.thresholds[band.index - 1]! : 0) : [];
    const wanted = this.wantedOn(ground);
    const far = path.length || this.state.chosen || cam.current.k > this.fitting(ground.home) * OVERVIEW ? [] : ground.far.filter((id) => wanted.reach.has(id));
    const origin = (path.length || far.length) && this.descent >= 1 ? this.canvas.getBoundingClientRect() : null;
    const metersPerPixel = 1 / (cam.current.k * worldLength(1, unproject(cam.current.x, cam.current.y).lat));
    const streets = this.loadStreets ? this.streetsFor(metersPerPixel) : [];
    const old = this.loadScan ? this.oldMapsFor(now / 1000) : { drawn: [], outlined: [], choices: [], fading: false };
    const busy = this.renderer.draw({
      width: cam.width,
      height: cam.height,
      time: now / 1000,
      motion: this.motion,
      camera: cam,
      free: { x: left, y: top, w: Math.max(0, cam.width - left - right), h: Math.max(0, cam.height - top - bottom) },
      keepClear: origin ? this.covered().map((r) => ({ ...r, x: r.x - origin.left, y: r.y - origin.top })) : [],
      ground,
      state: this.state,
      hovered: this.hovered,
      standIn: (id) => band.standIns.get(id) ?? id,
      shown: band.shown,
      wanted: wanted.places,
      lit: wanted.lit,
      holding: band.holding,
      web: band.web,
      path,
      far,
      streets,
      oldMaps: old.drawn,
      mapOutlines: old.outlined,
      metersPerPixel,
      descent: this.descent,
      falling: trip
        ? trip.stars.map((star, i) => ({ star, progress: ease(Math.min(1, Math.max(0, (this.descent - 0.15 - ((i * 0.618034) % 1) * 0.25) / 0.55))) }))
        : [],
    });
    const credits = this.renderer.credits;
    if (credits.join('\n') !== this.credits) {
      this.credits = credits.join('\n');
      this.events.credits(credits);
    }
    const drawn = old.drawn.map((d) => d.map);
    const shown = `${drawn.map((m) => m.key).join(' ')}|${old.choices.map((m) => m.key).join(' ')}`;
    if (shown !== this.shownMaps) {
      this.shownMaps = shown;
      this.events.oldMaps(drawn, old.choices);
    }
    return busy || old.fading;
  }

  /** The view in world units. */
  private viewBox(): Box {
    const cam = this.camera;
    const { k, x, y } = cam.current;
    const c = cam.centre;
    return { minX: x - c.x / k, minY: y - c.y / k, maxX: x + (cam.width - c.x) / k, maxY: y + (cam.height - c.y) / k };
  }

  /** The old maps to draw and to outline at `time` seconds, after asking for any picture the view calls for that has not been. */
  private oldMapsFor(time: number) {
    const at = mapsAt(this.maps, this.viewBox(), this.camera.current.k, this.mapStyle.picked);
    for (const src of at.fetch) {
      if (this.scans.has(src)) continue;
      this.scans.set(src, null);
      const map = this.maps.find((m) => m.src === src)!;
      void this.loadScan!(map).then((scan) => {
        if (scan) this.scans.set(src, { scan, at: performance.now() / 1000 });
        else this.failed.add(src);
        this.invalidate();
      });
    }
    let fading = false;
    const drawn = at.drawn.flatMap(({ map, amount }) => {
      const loaded = this.scans.get(map.src);
      if (!loaded) return [];
      const shown = this.motion ? Math.min(1, Math.max(0, (time - loaded.at) / MAP_FADE)) : 1;
      if (shown < 1) fading = true;
      return [{ map, scan: loaded.scan, alpha: this.mapStyle.strength * amount * shown, settled: amount * shown >= 1 }];
    });
    const outlined = at.outlined.filter((o) => !this.failed.has(o.map.src));
    const choices = at.choices.filter((m) => drawn.some((d) => d.map === m));
    return { drawn, outlined, choices: choices.length > 1 ? choices : [], fading };
  }

  /** The streets files loaded so far, after asking for any this view calls for that have not been. */
  private streetsFor(metersPerPixel: number): Streets[] {
    const { x, y } = this.camera.current;
    for (const path of streetsWanted(this.sites, this.viewBox(), metersPerPixel, unproject(x, y).lat)) {
      if (this.streets.has(path)) continue;
      this.streets.set(path, null);
      void this.loadStreets!(path).then((streets) => {
        this.streets.set(path, streets);
        if (streets) this.invalidate();
      });
    }
    return [...this.streets].flatMap(([path, streets]) => (streets ? [this.streetsPlaced(path, streets)] : []));
  }

  private streetsPlaced(path: string, streets: Streets): Streets {
    const known = this.placed.get(path);
    if (known) return known;
    const site = this.sites.find((s) => s.streets === path);
    const placed = site ? streetsBeside(streets, site.x) : streets;
    this.placed.set(path, placed);
    return placed;
  }

  /** What a pointer at client coordinates is over: an edge marker, a pin, then a piece of land. A place comes with the pointer's world x, in the copy of the world it is over. */
  private resolve(point: Point): { marker: string[] } | { place: string; x: number } | { map: string } | null {
    const ground = this.ground;
    if (!ground || this.descent < 1) return null;
    const rect = this.canvas.getBoundingClientRect();
    const px = point.x - rect.left;
    const py = point.y - rect.top;
    const marker = this.renderer.markerAt(px, py);
    if (marker) return { marker };
    const cam = this.camera;
    const c = cam.centre;
    const x = (px - c.x) / cam.current.k + cam.current.x;
    const pin = this.renderer.pinAt(px, py);
    if (pin) return { place: pin, x };
    const map = this.renderer.mapAt(px, py);
    if (map) return { map };
    const y = (py - c.y) / cam.current.k + cam.current.y;
    let best: { id: string; size: number } | null = null;
    const wanted = this.wantedOn(ground);
    for (const id of this.bandAt(ground, cam.current.k).shown) {
      const gp = ground.byId.get(id)!;
      if (!wanted.places.has(id)) continue;
      if (!gp.areas.some((a) => containsAround(a, x, y))) continue;
      const size = (gp.level.maxX - gp.level.minX) * (gp.level.maxY - gp.level.minY);
      if (!best || size < best.size) best = { id, size };
    }
    return best ? { place: best.id, x } : null;
  }

  private onHover(point: Point | null): void {
    const hit = point ? this.resolve(point) : null;
    this.canvas.classList.toggle('hit', hit !== null);
    const hovered = hit && 'place' in hit ? hit.place : null;
    if (hovered === this.hovered) return;
    this.hovered = hovered;
    this.invalidate();
  }

  private onTap(point: Point): void {
    clearTimeout(this.clearing);
    const hit = this.resolve(point);
    if (!hit) {
      this.clearing = setTimeout(() => this.events.choose(null), DOUBLE_TAP_MS);
      return;
    }
    if ('marker' in hit) {
      if (!this.state.path && hit.marker.length === 1) this.events.visit(hit.marker[0]!);
      else this.showPlaces(hit.marker);
    } else if ('map' in hit) this.events.pickMap(hit.map);
    else this.events.choose(hit.place);
  }

  private onDoubleTap(point: Point): void {
    clearTimeout(this.clearing);
    const hit = this.resolve(point);
    if (hit && 'place' in hit) {
      this.events.choose(hit.place);
      this.showPlace(hit.place, false, hit.x);
    } else if (!hit) {
      const rect = this.canvas.getBoundingClientRect();
      this.camera.zoomAt(point.x - rect.left, point.y - rect.top, 2);
      this.invalidate();
    }
  }
}
