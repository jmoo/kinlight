import type { Mode } from '../core/layout.js';
import { boxAround, Camera, frameMatches, type Journey, journey } from './camera.js';
import { Gestures, type Point } from './gestures.js';
import { type Hit, resolveHit } from './hit.js';
import type { Rect } from './labels.js';
import type { Insets, Renderer, SkyScene, SkyState } from './types.js';

/** How much closer than the whole system a chosen star is shown, at least. */
const CLOSE = 3;
/** How long a measurement of the page's controls is reused, in milliseconds. */
const MEASURE_EVERY = 150;

export interface SkyEvents {
  /** A star, or its name, was clicked or tapped (-1: empty sky). */
  select(index: number): void;
  /** The pointer is over a star or its name (-1: neither), at client coordinates. */
  hover(index: number, x: number, y: number): void;
  /** A link to another system was clicked, by its marker or its line: an index into `SkyScene.bridges`. */
  bridge(index: number): void;
  /** A system was clicked while every system is in view. */
  system(index: number): void;
}

/**
 * Owns the camera and the animation loop, turns taps and hovers into stars, links and systems,
 * and asks a `Renderer` to draw.
 * Frames are drawn only while something moves: the camera, a change of layout, a fade,
 * or the twinkle when motion is allowed.
 */
export class Sky {
  readonly camera = new Camera();
  private scene: SkyScene | null = null;
  private targets: Record<Mode, Float64Array> | null = null;
  private positions = new Float64Array(0);
  private screen = new Float64Array(0);
  private state: SkyState = {
    mode: 'dome',
    system: 0,
    selected: -1,
    hovered: -1,
    related: null,
    path: null,
    highlight: null,
    names: 'auto',
    hue: 'light',
    backdrop: 'town',
  };
  private settling = false;
  private flight: { journey: Journey; start: number; to: number; done: () => void } | null = null;
  private overview = false;
  private frame = 0;
  private started = performance.now();
  private lastTick = -1;
  private motion = true;
  private paused = false;
  private covered: () => readonly Rect[] = () => [];
  private coveredAt = -Infinity;
  private coveredRects: readonly Rect[] = [];
  private readonly cleanup: (() => void)[] = [];

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly renderer: Renderer,
    private readonly events: SkyEvents,
  ) {
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    this.motion = !reduced.matches;
    const onMotion = () => {
      this.motion = !reduced.matches;
      this.invalidate();
    };
    reduced.addEventListener('change', onMotion);
    this.cleanup.push(() => reduced.removeEventListener('change', onMotion));

    const observer = new ResizeObserver(() => this.resize());
    observer.observe(canvas);
    this.cleanup.push(() => observer.disconnect());
    const onDpr = () => this.resize();
    addEventListener('resize', onDpr);
    this.cleanup.push(() => removeEventListener('resize', onDpr));

    const gestures = new Gestures(canvas, this.camera, {
      busy: () => this.flight !== null,
      fling: () => this.motion,
      change: () => this.invalidate(),
      hover: (point) => this.onHover(point),
      tap: (point) => this.onTap(point),
    });
    this.cleanup.push(() => gestures.destroy());
    this.resize();
  }

  setScene(scene: SkyScene, targets: Record<Mode, Float64Array>): void {
    this.scene = scene;
    this.targets = targets;
    this.renderer.setScene(scene);
    this.positions = targets[this.state.mode].slice();
    this.screen = new Float64Array(this.positions.length);
    this.fit(true);
  }

  update(patch: Partial<SkyState>): void {
    const modeChanged = patch.mode !== undefined && patch.mode !== this.state.mode;
    this.state = { ...this.state, ...patch };
    if (modeChanged) {
      this.settling = true;
      if (!this.motion && this.targets) this.positions = this.targets[this.state.mode].slice();
      if (this.state.selected >= 0) this.lookAt(this.state.selected);
      else this.fit();
    }
    this.invalidate();
  }

  /** Changes the room the sky is framed in. The stars stay where they stand on screen, except during a flight. */
  setInsets(insets: Insets): void {
    const c = this.camera.insets;
    if (c.left === insets.left && c.right === insets.right && c.top === insets.top && c.bottom === insets.bottom) return;
    if (this.flight) this.camera.insets = insets;
    else this.camera.holdInsets(insets);
    this.invalidate();
  }

  /** Frames the system being visited. */
  fit(instant = false): void {
    if (!this.targets || !this.scene) return;
    const xy = this.targets[this.state.mode];
    const box = boxAround(xy, this.scene.systems[this.state.system]?.members);
    if (!box) return;
    const margin = this.camera.width > 900 ? 50 : 22;
    const all = boxAround(xy);
    this.camera.worldZoom = all ? this.camera.zoomToFit(all.minX, all.minY, all.maxX, all.maxY, margin) : this.camera.fitZoom;
    if (this.scene.systems.length > 1) this.camera.frame(box, instant || !this.motion);
    else this.camera.fit(box.minX, box.minY, box.maxX, box.maxY, margin, instant || !this.motion);
    this.invalidate();
  }

  /**
   * Frames those of `stars` in the system being visited, inside the insets and no closer than a
   * chosen star is shown. Returns false, leaving the camera, when none of them is in it.
   */
  frameStars(stars: ReadonlySet<number>, instant = false): boolean {
    const members = this.scene?.systems[this.state.system]?.members;
    if (!this.targets || !members) return false;
    const cam = this.camera;
    const view = frameMatches(this.targets[this.state.mode], members, stars, cam.width, cam.height, cam.insets, cam.fitZoom * CLOSE);
    if (!view) return false;
    cam.goTo(view, instant || !this.motion);
    this.invalidate();
    return true;
  }

  /**
   * Travels to another system, or across this one, ending on a star (-1: the whole system)
   * with that system being visited, then calls `done`. Instant under reduced motion.
   */
  fly(system: number, star: number, done: () => void): void {
    if (!this.targets) return;
    const from = { ...this.camera.current };
    this.state = { ...this.state, system };
    this.fit();
    if (star >= 0) this.lookAt(star);
    const to = { ...this.camera.target };
    if (!this.motion) {
      this.camera.current = { ...to };
      this.invalidate();
      done();
      return;
    }
    this.camera.current = from;
    this.camera.target = { ...from };
    this.flight = { journey: journey(from, to, Math.hypot(this.camera.width, this.camera.height)), start: performance.now(), to: system, done };
    this.invalidate();
  }

  /** Brings a star into view. */
  lookAt(index: number): void {
    if (!this.targets || index < 0) return;
    const xy = this.targets[this.state.mode];
    this.camera.lookAt(xy[2 * index]!, xy[2 * index + 1]!, this.camera.fitZoom * CLOSE);
    if (!this.motion) this.camera.current = { ...this.camera.target };
    this.invalidate();
  }

  /** Where a star stands on screen now, in CSS pixels from the canvas's top left. */
  whereIs(index: number): Point {
    return { x: this.camera.toScreenX(this.positions[2 * index]!), y: this.camera.toScreenY(this.positions[2 * index + 1]!) };
  }

  /** Tells the sky what the page draws over it, as client rectangles, measured while markers are placed. */
  keepClear(covered: () => readonly Rect[]): void {
    this.covered = covered;
  }

  /** What the page draws over the canvas, in canvas pixels. */
  private coveredNow(): readonly Rect[] {
    const now = performance.now();
    if (now - this.coveredAt < MEASURE_EVERY) return this.coveredRects;
    this.coveredAt = now;
    const rects = this.covered();
    const origin = rects.length ? this.canvas.getBoundingClientRect() : null;
    this.coveredRects = origin ? rects.map((r) => ({ ...r, x: r.x - origin.left, y: r.y - origin.top })) : rects;
    return this.coveredRects;
  }

  /** While paused nothing is drawn; on resuming the camera stands where it was headed. */
  pause(paused: boolean): void {
    this.paused = paused;
    if (paused) return;
    this.camera.current = { ...this.camera.target };
    this.camera.velocity = { x: 0, y: 0 };
    this.invalidate();
  }

  zoomBy(factor: number): void {
    const c = this.camera.centre;
    this.camera.zoomAt(c.x, c.y, factor);
    this.invalidate();
  }

  destroy(): void {
    cancelAnimationFrame(this.frame);
    for (const f of this.cleanup) f();
    this.renderer.destroy();
  }

  private resize(): void {
    const rect = this.canvas.getBoundingClientRect();
    const dpr = Math.min(2, devicePixelRatio || 1);
    if (rect.width === this.camera.width && rect.height === this.camera.height && this.canvas.width === Math.round(rect.width * dpr)) return;
    this.camera.width = rect.width;
    this.camera.height = rect.height;
    this.renderer.resize(rect.width, rect.height, dpr);
    this.coveredAt = -Infinity;
    if (this.state.selected < 0) {
      this.fit(true);
      if (this.state.highlight) this.frameStars(this.state.highlight, true);
    }
    this.invalidate();
  }

  /** Asks for a frame. */
  invalidate(): void {
    if (!this.frame && !this.paused) this.frame = requestAnimationFrame((t) => this.tick(t));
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
    if (this.settling && this.targets) {
      const target = this.targets[this.state.mode];
      const f = this.motion ? 1 - Math.exp(-dt * 5) : 1;
      let worst = 0;
      for (let i = 0; i < target.length; i++) {
        const d = target[i]! - this.positions[i]!;
        this.positions[i] = this.positions[i]! + d * f;
        worst = Math.max(worst, Math.abs(d));
      }
      if (worst * this.camera.current.k < 0.2) {
        this.positions.set(target);
        this.settling = false;
      } else moving = true;
    }
    const cam = this.camera;
    const c = cam.centre;
    const { x, y, k } = cam.current;
    this.overview = (this.scene?.systems.length ?? 0) > 1 && k <= Math.min(cam.fitZoom * 0.6, cam.worldZoom * 1.6);
    for (let i = 0; i < this.positions.length; i += 2) {
      this.screen[i] = (this.positions[i]! - x) * k + c.x;
      this.screen[i + 1] = (this.positions[i + 1]! - y) * k + c.y;
    }
    const busy = this.renderer.draw(
      {
        width: cam.width,
        height: cam.height,
        time: (now - this.started) / 1000,
        motion: this.motion,
        camera: cam,
        positions: this.positions,
        screen: this.screen,
        insets: cam.insets,
        overview: this.overview,
        travel: flight ? { to: flight.to, progress } : null,
        covered: () => this.coveredNow(),
      },
      this.state,
    );
    if (flight && progress >= 1) {
      this.flight = null;
      flight.done();
    }
    if (moving || busy || (this.motion && this.scene)) this.invalidate();
    else this.lastTick = -1;
  }

  /** The star nearest a canvas point, if it is close enough to pick. Only systems near the point are searched. */
  private pick(px: number, py: number): number {
    if (!this.scene || this.overview) return -1;
    const cam = this.camera;
    const reach = 60;
    let best = -1;
    let bestD = Infinity;
    for (const system of this.scene.systems) {
      const b = system.bounds;
      if (px < cam.toScreenX(b.minX) - reach || px > cam.toScreenX(b.maxX) + reach) continue;
      if (py < cam.toScreenY(b.minY) - reach || py > cam.toScreenY(b.maxY) + reach) continue;
      for (const i of system.members) {
        const d = Math.hypot(this.screen[2 * i]! - px, this.screen[2 * i + 1]! - py);
        if (d < bestD) {
          bestD = d;
          best = i;
        }
      }
    }
    if (best < 0) return -1;
    return bestD < this.renderer.hitRadius(this.scene.stars[best]!, this.camera.zoom) ? best : -1;
  }

  /** What a click at a client point means, by `resolveHit`. */
  private resolve(clientX: number, clientY: number): Hit | null {
    const rect = this.canvas.getBoundingClientRect();
    const px = clientX - rect.left;
    const py = clientY - rect.top;
    return resolveHit({
      marked: () => this.renderer.target(px, py, false),
      star: () => this.pick(px, py),
      label: () => (this.overview ? -1 : this.renderer.labelAt(px, py)),
      line: () => this.renderer.target(px, py, true),
    });
  }

  private onHover(point: Point | null): void {
    if (!point) {
      this.events.hover(-1, 0, 0);
      return;
    }
    const hit = this.resolve(point.x, point.y);
    this.canvas.classList.toggle('hit', hit !== null);
    this.events.hover(hit && 'star' in hit ? hit.star : -1, point.x, point.y);
  }

  private onTap(point: Point): void {
    const hit = this.resolve(point.x, point.y);
    if (hit && 'bridge' in hit) this.events.bridge(hit.bridge);
    else if (hit && 'system' in hit) this.events.system(hit.system);
    else if (!this.overview) this.events.select(hit ? hit.star : -1);
  }
}
