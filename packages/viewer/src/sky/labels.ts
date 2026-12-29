/** A screen rectangle in CSS pixels. */
export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** A star's name to place beside it. */
export interface LabelRequest {
  kind: 'label';
  star: number;
  /** The star's screen position. */
  x: number;
  y: number;
  w: number;
  h: number;
  /** Clear space between the star's centre and the label. */
  off: number;
  /** Placed at the least crowded position when none is clear, instead of dropped. */
  keep: boolean;
  /** Counts against the budget of optional labels. */
  optional: boolean;
}

/** A link's marker at the edge of the view, which may slide along that edge. */
export interface MarkerRequest {
  kind: 'marker';
  bridge: number;
  /** Where it sits before sliding. */
  box: Rect;
  /** Unit direction it slides in. */
  along: { x: number; y: number };
  /** It never leaves this. Its unslid box lies inside it. */
  inside: Rect;
  /** The star the link leaves from: the marker never covers it or its label. */
  star: number;
  /** The star's disc. */
  disc: Rect;
  /** Placed at the least crowded position when none is clear, instead of dropped. */
  keep: boolean;
}

export type Placeable = LabelRequest | MarkerRequest;

/** Where things were placed: per star its label's slot, per bridge its marker's step along the edge. */
export interface Placement {
  labels: Map<number, { slot: number; box: Rect }>;
  markers: Map<number, { step: number; box: Rect }>;
}

/** Whether a bridge's marker stands elsewhere than it did, or has come or gone. */
export function markerMoved(before: Placement | null, now: Placement, bridge: number): boolean {
  const a = before?.markers.get(bridge)?.box;
  const b = now.markers.get(bridge)?.box;
  return a?.x !== b?.x || a?.y !== b?.y;
}

export interface PlaceOptions {
  /** Labels must lie inside it to count as clear. */
  view: Rect;
  /** At most this many optional labels. */
  budget: number;
  /** At most this many markers that are not kept. */
  quietMarkers: number;
  /** The last frame's placement: each label and marker tries its old position first. */
  previous: Placement | null;
  /** Kept labels that stay at their old position this frame whatever it costs, so a label does not flicker between two. */
  hold?: (star: number) => boolean;
  /** Pixels of clear space a label needs around a position it did not have last frame. One shown last frame takes a position without it rather than vanish. */
  margin?: number;
  /** Pixels a label needs between such a position and the edge of the view, beyond `margin`, on the same terms. */
  edge?: number;
  /** What the page draws over the sky, such as its buttons and captions: no marker is placed under any of them. */
  avoid?: readonly Rect[];
}

/** Label positions around a star in order of preference: right, left, above, below, then the diagonals. */
export const SLOTS = ['right', 'left', 'above', 'below', 'upper right', 'lower right', 'upper left', 'lower left'] as const;

/** Steps a marker may slide along its edge, in order of preference, in marker heights: as far as `inside` reaches either way. */
function stepsOf(m: MarkerRequest): number[] {
  const n = Math.ceil(Math.max(m.inside.w, m.inside.h) / (m.box.h + 4));
  const out = [0];
  for (let i = 1; i <= n; i++) out.push(i, -i);
  return out;
}
const D = Math.SQRT1_2;
/** How much less of a kept label must be covered, as a share of its area, before it moves. */
const MOVE_GAIN = 0.35;

export function slotBox(r: LabelRequest, slot: number): Rect {
  const { x, y, w, h, off } = r;
  const d = off * D;
  switch (SLOTS[slot]) {
    case 'right':
      return { x: x + off, y: y - h / 2, w, h };
    case 'left':
      return { x: x - off - w, y: y - h / 2, w, h };
    case 'above':
      return { x: x - w / 2, y: y - off - h, w, h };
    case 'below':
      return { x: x - w / 2, y: y + off, w, h };
    case 'upper right':
      return { x: x + d, y: y - d - h, w, h };
    case 'lower right':
      return { x: x + d, y: y + d, w, h };
    case 'upper left':
      return { x: x - d - w, y: y - d - h, w, h };
    default:
      return { x: x - d - w, y: y + d, w, h };
  }
}

function stepBox(m: MarkerRequest, step: number): Rect {
  const s = step * (m.box.h + 4);
  return { ...m.box, x: m.box.x + m.along.x * s, y: m.box.y + m.along.y * s };
}

const area = (a: Rect, b: Rect) =>
  Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));

const intersects = (a: Rect, b: Rect) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;

/** `r` grown by `by` on every side, or shrunk when `by` is negative. */
const grow = (r: Rect, by: number): Rect => (by ? { x: r.x - by, y: r.y - by, w: r.w + 2 * by, h: r.h + 2 * by } : r);

/** The area of a rectangle outside the view: exactly 0 for one inside it. */
const beyond = (r: Rect, view: Rect) =>
  r.x >= view.x && r.y >= view.y && r.x + r.w <= view.x + view.w && r.y + r.h <= view.y + view.h ? 0 : r.w * r.h - area(r, view);

/** Placed rectangles, bucketed by screen cell so a query looks only at its neighbours. */
class RectGrid {
  private readonly cells = new Map<number, Rect[]>();

  constructor(private readonly size: number) {}

  add(r: Rect): void {
    for (const key of this.keys(r)) {
      const cell = this.cells.get(key);
      if (cell) cell.push(r);
      else this.cells.set(key, [r]);
    }
  }

  /** The total area of `r` covered by placed rectangles. */
  covered(r: Rect): number {
    let total = 0;
    const seen = new Set<Rect>();
    for (const key of this.keys(r))
      for (const o of this.cells.get(key) ?? []) {
        if (seen.has(o)) continue;
        seen.add(o);
        total += area(r, o);
      }
    return total;
  }

  private *keys(r: Rect): Generator<number> {
    const x0 = Math.floor(r.x / this.size);
    const x1 = Math.floor((r.x + r.w) / this.size);
    const y0 = Math.floor(r.y / this.size);
    const y1 = Math.floor((r.y + r.h) / this.size);
    for (let cx = x0; cx <= x1; cx++) for (let cy = y0; cy <= y1; cy++) yield (cx + 32768) * 65536 + (cy + 32768);
  }
}

/**
 * Places labels and markers in the order given, each at the first clear position in its
 * order of preference, trying last frame's position first. One that finds no clear position
 * is dropped, or when kept goes where it overlaps least. Deterministic for the same input.
 */
export function placeLabels(items: readonly Placeable[], options: PlaceOptions): Placement {
  const { view, previous, margin = 0, edge = 0, avoid = [] } = options;
  const inner = grow(view, -edge);
  const grid = new RectGrid(64);
  const placed: Placement = { labels: new Map(), markers: new Map() };
  const markersOf = new Map<number, Rect[]>();
  /** Whether a marker may not stand at `box` whatever else is there: outside its bounds, on its star or its name, or under the page. */
  const barred = (m: MarkerRequest, box: Rect) => {
    const label = placed.labels.get(m.star)?.box;
    return beyond(box, m.inside) > 0 || intersects(box, m.disc) || (label !== undefined && intersects(box, label)) || avoid.some((r) => intersects(box, r));
  };
  let budget = options.budget;
  let quiet = options.quietMarkers;
  // Where each label yet to be placed was last frame: one that has to move keeps off these if it can.
  const held = new Map<number, Rect>();
  for (const item of items) {
    if (item.kind !== 'label') continue;
    const old = previous?.labels.get(item.star)?.slot;
    if (old !== undefined) held.set(item.star, slotBox(item, old));
  }

  // First, everything shown last frame whose old position is still clear stays there, whatever its
  // order: a label or marker that moves or appears never takes the place of one that can stay.
  const stayed = new Set<Placeable>();
  for (const item of items) {
    if (item.kind === 'label') {
      const old = previous?.labels.get(item.star)?.slot;
      if (old === undefined || (item.optional && budget <= 0)) continue;
      const box = slotBox(item, old);
      if (grid.covered(box) + beyond(box, view) > 0) continue;
      grid.add(box);
      placed.labels.set(item.star, { slot: old, box });
      held.delete(item.star);
      stayed.add(item);
      if (item.optional) budget--;
    } else {
      const old = previous?.markers.get(item.bridge)?.step;
      if (old === undefined || (!item.keep && quiet <= 0)) continue;
      const box = stepBox(item, old);
      if (barred(item, box) || grid.covered(box) + beyond(box, view) > 0) continue;
      grid.add(box);
      placed.markers.set(item.bridge, { step: old, box });
      (markersOf.get(item.star) ?? markersOf.set(item.star, []).get(item.star)!).push(box);
      stayed.add(item);
      if (!item.keep) quiet--;
    }
  }

  for (const item of items) {
    if (stayed.has(item)) continue;
    if (item.kind === 'label') {
      held.delete(item.star);
      if (item.optional && budget <= 0) continue;
      const own = markersOf.get(item.star) ?? [];
      const old = previous?.labels.get(item.star)?.slot;
      const order = old === undefined ? SLOTS.map((_, i) => i) : [old, ...SLOTS.map((_, i) => i).filter((i) => i !== old)];
      const costWith = (room: number, others: boolean) => (slot: number) => {
        const box = slot === old ? slotBox(item, slot) : grow(slotBox(item, slot), room);
        if (own.some((m) => intersects(box, m))) return Infinity;
        let c = grid.covered(box) + beyond(box, slot !== old && room ? inner : view);
        if (others && slot !== old) for (const r of held.values()) c += area(box, r);
        return c;
      };
      const cost = costWith(margin, false);
      // One that has to move squeezes in where no other label was, with the margin or without, before it takes another's place.
      let best =
        (old === undefined ? null : (choose(order, costWith(margin, true), false) ?? choose(order, costWith(0, true), false))) ??
        choose(order, cost, item.keep) ??
        (old === undefined ? null : choose(order, costWith(0, false), false));
      if (best === null) continue;
      // A kept label leaves its old position only for one that is clearly better, and not while held.
      if (item.keep && old !== undefined && best !== old) {
        const was = cost(old);
        if (Number.isFinite(was) && (options.hold?.(item.star) || was - cost(best) < MOVE_GAIN * item.w * item.h)) best = old;
      }
      const box = slotBox(item, best);
      grid.add(box);
      placed.labels.set(item.star, { slot: best, box });
      if (item.optional) budget--;
    } else {
      if (!item.keep && quiet <= 0) continue;
      const old = previous?.markers.get(item.bridge)?.step;
      const steps = stepsOf(item);
      const order = old === undefined ? steps : [old, ...steps.filter((s) => s !== old)];
      const best = choose(order, (step) => {
        const box = stepBox(item, step);
        return barred(item, box) ? Infinity : grid.covered(box) + beyond(box, view);
      }, item.keep);
      if (best === null) continue;
      const box = stepBox(item, best);
      grid.add(box);
      placed.markers.set(item.bridge, { step: best, box });
      (markersOf.get(item.star) ?? markersOf.set(item.star, []).get(item.star)!).push(box);
      if (!item.keep) quiet--;
    }
  }
  return inOrder(items, placed);
}

/** The placement with labels and markers listed in the order of `items`. */
function inOrder(items: readonly Placeable[], placed: Placement): Placement {
  const out: Placement = { labels: new Map(), markers: new Map() };
  for (const item of items) {
    if (item.kind === 'label') {
      const label = placed.labels.get(item.star);
      if (label) out.labels.set(item.star, label);
    } else {
      const marker = placed.markers.get(item.bridge);
      if (marker) out.markers.set(item.bridge, marker);
    }
  }
  return out;
}

/** The first candidate costing nothing; failing that, when `keep`, the cheapest finite one. */
function choose(order: readonly number[], cost: (candidate: number) => number, keep: boolean): number | null {
  let best: number | null = null;
  let bestCost = Infinity;
  for (const candidate of order) {
    const c = cost(candidate);
    if (c === 0) return candidate;
    if (keep && c < bestCost) {
      best = candidate;
      bestCost = c;
    }
  }
  return best;
}

/** A label on its way to where it was placed. Offsets are from its anchor, in CSS pixels. */
export interface Glide<T> {
  ox: number;
  oy: number;
  tx: number;
  ty: number;
  /** 0 to 1. */
  alpha: number;
  slot: number;
  /** When it last changed slot, in seconds. */
  moved: number;
  placed: boolean;
  /** What to draw, as of the last frame it was placed. */
  data: T;
}

/** Where a label was placed this frame: its offset from its anchor, and its slot. */
export interface GlideTarget<T> {
  dx: number;
  dy: number;
  slot: number;
  data: T;
}

/** Seconds a label takes to glide most of the way to a new position, and to fade in or out. */
const LABEL_GLIDE = 0.1;
const LABEL_FADE = 0.22;
/** Seconds a label stays where it is after moving, before it may move again. */
const LABEL_HOLD = 0.7;

/** Labels easing toward where they were last placed, fading in as they are placed and out once they are not. */
export class Glides<K, T> {
  readonly items = new Map<K, Glide<T>>();
  private time = -1;

  clear(): void {
    this.items.clear();
    this.time = -1;
  }

  /** Whether a label moved too recently, as of `time` in seconds, to move again. */
  held(key: K, time: number): boolean {
    return time - (this.items.get(key)?.moved ?? -Infinity) < LABEL_HOLD;
  }

  /**
   * Moves each label a step toward where it was placed and fades it in, and fades out those no
   * longer placed, at `time` in seconds. Without `motion` they arrive at once. Returns true while
   * any is still moving or fading.
   */
  update(placed: Iterable<[K, GlideTarget<T>]>, time: number, motion: boolean): boolean {
    const dt = this.time < 0 ? 0 : Math.min(0.1, Math.max(0, time - this.time));
    this.time = time;
    for (const m of this.items.values()) m.placed = false;
    for (const [key, { dx, dy, slot, data }] of placed) {
      let m = this.items.get(key);
      if (!m) {
        m = { ox: dx, oy: dy, tx: dx, ty: dy, alpha: 0, slot, moved: -Infinity, placed: true, data };
        this.items.set(key, m);
      } else if (m.slot !== slot) {
        m.slot = slot;
        m.moved = time;
      }
      m.tx = dx;
      m.ty = dy;
      m.placed = true;
      m.data = data;
    }
    const k = motion ? 1 - Math.exp(-dt / LABEL_GLIDE) : 1;
    const da = motion ? dt / LABEL_FADE : 1;
    let busy = false;
    for (const [key, m] of this.items) {
      m.ox += (m.tx - m.ox) * k;
      m.oy += (m.ty - m.oy) * k;
      if (Math.abs(m.tx - m.ox) + Math.abs(m.ty - m.oy) < 0.4) {
        m.ox = m.tx;
        m.oy = m.ty;
      } else busy = true;
      m.alpha = m.placed ? Math.min(1, m.alpha + da) : m.alpha - da;
      if (!m.placed && m.alpha <= 0) this.items.delete(key);
      else if (m.alpha < 1) busy = true;
    }
    return busy;
  }
}
