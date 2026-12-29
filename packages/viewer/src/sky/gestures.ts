import type { Camera } from './camera.js';

export interface Point {
  x: number;
  y: number;
}

/** What gestures ask of their owner. Points are in client coordinates. */
export interface GestureHandlers {
  /** Input is ignored while this is true, except that leaving still clears the hover. */
  busy(): boolean;
  /** Whether a released drag carries on moving. */
  fling(): boolean;
  /** The camera moved. */
  change(): void;
  /** A mouse moved with no button held, or null when the pointer left or a drag began. */
  hover(point: Point | null): void;
  /** A press was released without dragging. */
  tap(point: Point): void;
  /** A second tap soon after and close to the first, given instead of its `tap`. Without it every tap is a `tap`. */
  doubleTap?(point: Point): void;
}

const DRAG_THRESHOLD = 5;
/** A second tap within this many milliseconds and pixels of the first makes a double tap. */
export const DOUBLE_TAP_MS = 320;
export const DOUBLE_TAP_PX = 24;

export interface Tap extends Point {
  /** Milliseconds, as an event's `timeStamp`. */
  t: number;
}

export const isDoubleTap = (first: Tap | null, second: Tap): boolean =>
  first !== null && second.t - first.t <= DOUBLE_TAP_MS && Math.hypot(second.x - first.x, second.y - first.y) <= DOUBLE_TAP_PX;

/**
 * Drag, fling, two-finger pinch and wheel zoom on an element, applied to a camera, and taps.
 * The element carries the class `drag` while a drag is under way.
 */
export class Gestures {
  private pointers = new Map<number, Point>();
  private drag: { x: number; y: number; moved: boolean; t: number; vx: number; vy: number } | null = null;
  private pinch: { distance: number; x: number; y: number } | null = null;
  private lastTap: Tap | null = null;
  private readonly cleanup: (() => void)[] = [];

  constructor(
    private readonly element: HTMLElement,
    private readonly camera: Camera,
    private readonly handlers: GestureHandlers,
  ) {
    this.listen('pointerdown', (e) => this.onDown(e));
    this.listen('pointermove', (e) => this.onMove(e));
    this.listen('pointerup', (e) => this.onUp(e));
    this.listen('pointercancel', (e) => this.onUp(e, true));
    this.listen('pointerleave', () => {
      if (!this.drag) this.handlers.hover(null);
    });
    this.listen('wheel', (e) => this.onWheel(e), { passive: false });
  }

  destroy(): void {
    for (const f of this.cleanup) f();
  }

  private listen<K extends keyof HTMLElementEventMap>(
    type: K,
    handler: (e: HTMLElementEventMap[K]) => void,
    options?: AddEventListenerOptions,
  ): void {
    this.element.addEventListener(type, handler, options);
    this.cleanup.push(() => this.element.removeEventListener(type, handler, options));
  }

  private onDown(e: PointerEvent): void {
    if (this.handlers.busy()) return;
    this.element.setPointerCapture(e.pointerId);
    this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    this.camera.velocity = { x: 0, y: 0 };
    if (this.pointers.size === 1) {
      this.drag = { x: e.clientX, y: e.clientY, moved: false, t: e.timeStamp, vx: 0, vy: 0 };
    } else if (this.pointers.size === 2) {
      const [a, b] = [...this.pointers.values()] as [Point, Point];
      this.pinch = { distance: Math.hypot(a.x - b.x, a.y - b.y), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      if (this.drag) this.drag.moved = true;
    }
  }

  private onMove(e: PointerEvent): void {
    const previous = this.pointers.get(e.pointerId);
    if (!previous) {
      if (e.pointerType === 'mouse' && !this.handlers.busy()) this.handlers.hover({ x: e.clientX, y: e.clientY });
      return;
    }
    this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const rect = this.element.getBoundingClientRect();
    if (this.pinch && this.pointers.size >= 2) {
      const [a, b] = [...this.pointers.values()] as [Point, Point];
      const distance = Math.hypot(a.x - b.x, a.y - b.y);
      const mx = (a.x + b.x) / 2;
      const my = (a.y + b.y) / 2;
      this.camera.panBy(mx - this.pinch.x, my - this.pinch.y);
      if (this.pinch.distance > 0) this.camera.zoomAt(mx - rect.left, my - rect.top, distance / this.pinch.distance);
      this.camera.current = { ...this.camera.target };
      this.pinch = { distance, x: mx, y: my };
      this.handlers.change();
      return;
    }
    const drag = this.drag;
    if (!drag) return;
    if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > DRAG_THRESHOLD) {
      drag.moved = true;
      this.element.classList.add('drag');
      this.handlers.hover(null);
    }
    if (drag.moved) {
      const dx = e.clientX - previous.x;
      const dy = e.clientY - previous.y;
      this.camera.panBy(dx, dy);
      const dt = Math.max(1, e.timeStamp - drag.t) / 1000;
      const k = this.camera.current.k;
      drag.vx = drag.vx * 0.6 + (-dx / k / dt) * 0.4;
      drag.vy = drag.vy * 0.6 + (-dy / k / dt) * 0.4;
      drag.t = e.timeStamp;
      this.handlers.change();
    }
  }

  private onUp(e: PointerEvent, cancelled = false): void {
    this.pointers.delete(e.pointerId);
    if (this.pointers.size >= 1) {
      this.pinch = null;
      const rest = [...this.pointers.values()][0]!;
      this.drag = { x: rest.x, y: rest.y, moved: true, t: e.timeStamp, vx: 0, vy: 0 };
      return;
    }
    this.pinch = null;
    const drag = this.drag;
    this.drag = null;
    this.element.classList.remove('drag');
    if (!drag || cancelled) return;
    if (!drag.moved) {
      const tap = { x: e.clientX, y: e.clientY, t: e.timeStamp };
      if (this.handlers.doubleTap && isDoubleTap(this.lastTap, tap)) {
        this.lastTap = null;
        this.handlers.doubleTap(tap);
      } else {
        this.lastTap = tap;
        this.handlers.tap(tap);
      }
      return;
    }
    if (this.handlers.fling() && e.timeStamp - drag.t < 80) {
      this.camera.velocity = { x: drag.vx, y: drag.vy };
      this.handlers.change();
    }
  }

  private onWheel(e: WheelEvent): void {
    e.preventDefault();
    if (this.handlers.busy()) return;
    const rect = this.element.getBoundingClientRect();
    const delta = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
    this.camera.zoomAt(e.clientX - rect.left, e.clientY - rect.top, Math.exp(-delta * (e.ctrlKey ? 0.01 : 0.0016)));
    this.handlers.change();
  }
}
