import { describe, expect, it } from 'vitest';
import { type GlideTarget, Glides, type LabelRequest, type MarkerRequest, type Placement, placeLabels, type Rect, SLOTS, slotBox } from '../src/sky/labels.js';
import { rng } from '../src/core/random.js';

const view: Rect = { x: 0, y: 0, w: 1200, h: 800 };
const options = { view, budget: Infinity, quietMarkers: 6, previous: null };

/** A dense knot of stars with names of varied length, brightest first. */
function knot(seed: number, n: number, keep: boolean, dx = 0, dy = 0): LabelRequest[] {
  const r = rng(seed);
  return Array.from({ length: n }, (_, star) => ({
    kind: 'label',
    star,
    x: 500 + r() * 200 + dx,
    y: 350 + r() * 120 + dy,
    w: 40 + r() * 60,
    h: 14,
    off: 8,
    keep,
    optional: true,
  }));
}

const intersects = (a: Rect, b: Rect) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;

function overlapping(boxes: Rect[]): [number, number][] {
  const out: [number, number][] = [];
  for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) if (intersects(boxes[i]!, boxes[j]!)) out.push([i, j]);
  return out;
}

function overlapArea(boxes: Rect[]): number {
  let total = 0;
  for (const [i, j] of overlapping(boxes)) {
    const a = boxes[i]!;
    const b = boxes[j]!;
    total += (Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * (Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
  }
  return total;
}

const slots = (p: Placement) => [...p.labels].map(([star, { slot }]) => [star, slot]);

describe('placing names', () => {
  it('puts a lone name to the right of its star', () => {
    const [label] = knot(1, 1, false);
    const placed = placeLabels([label!], options);
    expect(SLOTS[placed.labels.get(0)!.slot]).toBe('right');
    expect(placed.labels.get(0)!.box.x).toBe(label!.x + label!.off);
  });

  it('never overlaps two names when names are shown where they fit, and drops the ones that do not', () => {
    const labels = knot(7, 60, false);
    const placed = placeLabels(labels, options);
    const boxes = [...placed.labels.values()].map((p) => p.box);
    expect(overlapping(boxes)).toEqual([]);
    expect(placed.labels.size).toBeGreaterThan(10);
    expect(placed.labels.size).toBeLessThan(60);
  });

  it('tries the other sides of a star before giving up on it', () => {
    const left: LabelRequest = { kind: 'label', star: 0, x: 400, y: 400, w: 60, h: 14, off: 8, keep: false, optional: true };
    const near: LabelRequest = { ...left, star: 1, x: 420 };
    const placed = placeLabels([left, near], options);
    expect([...placed.labels.values()].map((p) => SLOTS[p.slot])).toEqual(['right', 'above']);
  });

  it('places every name when all names are asked for, overlapping far less than names all to the right', () => {
    const labels = knot(7, 40, true);
    const placed = placeLabels(labels, options);
    expect(placed.labels.size).toBe(40);
    const crowded = overlapArea(labels.map((l) => slotBox(l, 0)));
    const spread = overlapArea([...placed.labels.values()].map((p) => p.box));
    expect(spread).toBeLessThan(crowded / 2);
  });

  it('keeps no more optional names than the budget, and every name that is not optional', () => {
    const labels = knot(3, 20, false).map((l, i) => ({ ...l, x: 40 + i * 50, y: 40 + i * 30, optional: i % 2 === 0 }));
    const placed = placeLabels(labels, { ...options, budget: 3 });
    expect([...placed.labels.keys()]).toEqual([0, 1, 2, 3, 4, 5, 7, 9, 11, 13, 15, 17, 19]);
  });

  it('places the same way every time', () => {
    expect(slots(placeLabels(knot(11, 80, false), options))).toEqual(slots(placeLabels(knot(11, 80, false), options)));
  });

  it('keeps every name where it was across a small pan', () => {
    for (const keep of [false, true]) {
      let previous = placeLabels(knot(5, 50, keep), options);
      const before = slots(previous);
      for (let step = 1; step <= 6; step++) {
        previous = placeLabels(knot(5, 50, keep, step * 3, step * -2), { ...options, previous });
        expect(slots(previous)).toEqual(before);
      }
    }
  });

  it('keeps a name in its old position while that is clear, even when a preferred one is', () => {
    const label: LabelRequest = { kind: 'label', star: 0, x: 400, y: 400, w: 60, h: 14, off: 8, keep: false, optional: true };
    const previous: Placement = { labels: new Map([[0, { slot: 3, box: slotBox(label, 3) }]]), markers: new Map() };
    expect(SLOTS[placeLabels([label], { ...options, previous }).labels.get(0)!.slot]).toBe('below');
  });

  it('moves a name off the edge of the view', () => {
    const label: LabelRequest = { kind: 'label', star: 0, x: 1180, y: 400, w: 60, h: 14, off: 8, keep: false, optional: true };
    expect(SLOTS[placeLabels([label], options).labels.get(0)!.slot]).toBe('left');
  });

  it('places a name inside the view whatever its fractional pixels', () => {
    const label: LabelRequest = { kind: 'label', star: 0, x: 600, y: 400, w: 43.6, h: 15, off: 12.448529157249601, keep: false, optional: true };
    expect(SLOTS[placeLabels([label], options).labels.get(0)!.slot]).toBe('right');
  });
});

describe('steadying names from frame to frame', () => {
  /** Its name, to the right, ends 3 pixels inside the right edge of the view. */
  const near: LabelRequest = { kind: 'label', star: 0, x: 1129, y: 400, w: 60, h: 14, off: 8, keep: false, optional: true };
  const at = (label: LabelRequest, slot: number): Placement => ({ labels: new Map([[label.star, { slot, box: slotBox(label, slot) }]]), markers: new Map() });

  it('a name needs the margin clear around a spot to appear there, but keeps a spot it had with less', () => {
    expect(SLOTS[placeLabels([near], { ...options, margin: 6 }).labels.get(0)!.slot]).toBe('left');
    expect(SLOTS[placeLabels([near], { ...options, margin: 6, previous: at(near, 0) }).labels.get(0)!.slot]).toBe('right');
  });

  it('a name shown last frame moves without the margin rather than vanish', () => {
    // In the top left corner, with names below and to the right: only the left is clear, by 2 pixels.
    const cornered: LabelRequest = { ...near, x: 70, y: 12 };
    const right: LabelRequest = { ...cornered, star: 1, keep: true, optional: false, ...offsetTo({ x: 78, y: 5, w: 60, h: 14 }) };
    const below: LabelRequest = { ...right, star: 2, ...offsetTo({ x: 40, y: 20, w: 60, h: 14 }) };
    const walls = new Map([...at(right, 0).labels, ...at(below, 0).labels]);
    const shown = new Map([...walls, ...at(cornered, 0).labels]);
    expect(placeLabels([right, below, cornered], { ...options, margin: 6, previous: { labels: walls, markers: new Map() } }).labels.has(0)).toBe(false);
    expect(SLOTS[placeLabels([right, below, cornered], { ...options, margin: 6, previous: { labels: shown, markers: new Map() } }).labels.get(0)!.slot]).toBe('left');
  });

  it('a name that can stay where it was does, though one placed before it wants the spot', () => {
    const shown: LabelRequest = { kind: 'label', star: 0, x: 400, y: 400, w: 60, h: 14, off: 8, keep: false, optional: true };
    const first: LabelRequest = { ...shown, star: 1, y: 390 };
    const placed = placeLabels([first, shown], { ...options, previous: at(shown, 0) });
    expect(SLOTS[placed.labels.get(0)!.slot]).toBe('right');
    expect(SLOTS[placed.labels.get(1)!.slot]).not.toBe('right');
    expect([...placed.labels.keys()]).toEqual([1, 0]);
  });

  it('a name needs `edge` more room from the edge of the view to take a new spot', () => {
    const inside: LabelRequest = { ...near, x: 1120 };
    expect(SLOTS[placeLabels([inside], { ...options, margin: 6 }).labels.get(0)!.slot]).toBe('right');
    expect(SLOTS[placeLabels([inside], { ...options, margin: 6, edge: 16 }).labels.get(0)!.slot]).toBe('left');
  });

  it('a name that has to move goes where no other name was last frame', () => {
    const blocker: LabelRequest = { kind: 'label', star: 9, x: 398, y: 400, w: 60, h: 14, off: 10, keep: true, optional: false };
    const moving: LabelRequest = { kind: 'label', star: 0, x: 400, y: 400, w: 60, h: 14, off: 8, keep: false, optional: true };
    const staying: LabelRequest = { kind: 'label', star: 1, x: 330, y: 400, w: 60, h: 14, off: 8, keep: false, optional: true };
    const previous: Placement = { labels: new Map([...at(moving, 0).labels, ...at(staying, 0).labels]), markers: new Map() };
    const placed = placeLabels([blocker, moving, staying], { ...options, previous });
    expect(SLOTS[placed.labels.get(0)!.slot]).not.toBe('left');
    expect(SLOTS[placed.labels.get(1)!.slot]).toBe('right');
  });
});

/** Where a star goes for its name on the right to be `box`. */
function offsetTo(box: Rect): Pick<LabelRequest, 'x' | 'y' | 'w' | 'h' | 'off'> {
  return { x: box.x, y: box.y + box.h / 2, w: box.w, h: box.h, off: 0 };
}

describe('names easing toward where they were placed', () => {
  const target = (dx: number, slot = 0): GlideTarget<string> => ({ dx, dy: 0, slot, data: 'name' });

  it('fade in when placed and out when no longer, then are gone', () => {
    const glides = new Glides<number, string>();
    glides.update([[1, target(10)]], 0, true);
    expect(glides.items.get(1)!.alpha).toBe(0);
    glides.update([[1, target(10)]], 0.1, true);
    expect(glides.items.get(1)!.alpha).toBeCloseTo(0.1 / 0.22, 6);
    glides.update([[1, target(10)]], 0.2, true);
    expect(glides.update([[1, target(10)]], 0.3, true)).toBe(false);
    expect(glides.items.get(1)!.alpha).toBe(1);
    expect(glides.update([], 0.4, true)).toBe(true);
    expect(glides.items.get(1)!.alpha).toBeCloseTo(1 - 0.1 / 0.22, 6);
    glides.update([], 0.5, true);
    glides.update([], 0.6, true);
    expect(glides.items.has(1)).toBe(false);
  });

  it('glide to a new spot rather than jump, and hold it for a while', () => {
    const glides = new Glides<number, string>();
    glides.update([[1, target(10)]], 0, true);
    glides.update([[1, target(-50, 1)]], 0.05, true);
    const { ox } = glides.items.get(1)!;
    expect(ox).toBeLessThan(10);
    expect(ox).toBeGreaterThan(-50);
    expect(glides.held(1, 0.5)).toBe(true);
    expect(glides.held(1, 1)).toBe(false);
  });

  it('arrive at once without motion', () => {
    const glides = new Glides<number, string>();
    glides.update([[1, target(10)]], 0, false);
    glides.update([[1, target(-50, 1)]], 0.01, false);
    expect(glides.items.get(1)).toMatchObject({ ox: -50, alpha: 1 });
  });
});

describe('placing the markers of links that leave the view', () => {
  /** A star near the right edge whose link leaves to the right: its marker would sit on the star and its name. */
  const star: LabelRequest = { kind: 'label', star: 0, x: 1100, y: 400, w: 80, h: 14, off: 8, keep: true, optional: false };
  const marker = (bridge: number, keep: boolean): MarkerRequest => ({
    kind: 'marker',
    bridge,
    box: { x: 1000, y: 389, w: 194, h: 22 },
    along: { x: 0, y: 1 },
    inside: { x: 6, y: 6, w: 1188, h: 788 },
    star: 0,
    disc: { x: 1094, y: 394, w: 12, h: 12 },
    keep,
  });

  it('never cover the star they start from or its name, whichever is placed first', () => {
    for (const items of [
      [star, marker(0, true), marker(1, false)],
      [marker(0, true), marker(1, false), star],
    ]) {
      const placed = placeLabels(items, options);
      const name = placed.labels.get(0)!.box;
      for (const { box } of placed.markers.values()) {
        expect(intersects(box, name)).toBe(false);
        expect(intersects(box, marker(0, true).disc)).toBe(false);
      }
      expect(placed.markers.size).toBe(2);
      expect(overlapping([name, ...[...placed.markers.values()].map((m) => m.box)])).toEqual([]);
    }
  });

  it('slide along their edge and stay inside the view', () => {
    const placed = placeLabels([star, marker(0, true)], options);
    const { box } = placed.markers.get(0)!;
    expect(box.x).toBe(1000);
    expect(box.y).not.toBe(389);
    expect(box.y >= 6 && box.y + box.h <= 794).toBe(true);
  });

  it('push the names of other stars aside rather than sit on them', () => {
    const other: LabelRequest = { kind: 'label', star: 1, x: 960, y: 400, w: 60, h: 14, off: 8, keep: false, optional: true };
    const placed = placeLabels([marker(0, true), other], options);
    expect(intersects(placed.labels.get(1)!.box, placed.markers.get(0)!.box)).toBe(false);
  });

  it('show at most the allowed number of markers for links nobody has chosen', () => {
    const quiet = Array.from({ length: 10 }, (_, i): MarkerRequest => ({ ...marker(i, false), star: 100 + i, box: { x: 6, y: 6 + i * 60, w: 100, h: 22 } }));
    expect(placeLabels(quiet, { ...options, quietMarkers: 6 }).markers.size).toBe(6);
  });

  describe('beside the page’s own controls', () => {
    /** A marker in the bottom left corner, free to climb the left edge. */
    const corner = (bridge: number, keep = true): MarkerRequest => ({
      kind: 'marker',
      bridge,
      box: { x: 6, y: 772, w: 160, h: 22 },
      along: { x: 0, y: -1 },
      inside: { x: 6, y: 6, w: 1188, h: 788 },
      star: 50 + bridge,
      disc: { x: 600, y: 300, w: 12, h: 12 },
      keep,
    });
    /** A caption at the bottom left, two lines high. */
    const caption: Rect = { x: 28, y: 730, w: 180, h: 60 };
    /** A dock of buttons along the whole bottom of a phone, and a title block across its top. */
    const dock: Rect = { x: 0, y: 700, w: 1200, h: 100 };

    it('never puts a marker under a control, climbing the edge above it', () => {
      const placed = placeLabels([corner(0)], { ...options, avoid: [caption] });
      const { box } = placed.markers.get(0)!;
      expect(intersects(box, caption)).toBe(false);
      expect(box.x).toBe(6);
      expect(box.y + box.h).toBeLessThanOrEqual(caption.y);
    });

    it('keeps the corner when nothing covers it', () => {
      expect(placeLabels([corner(0)], { ...options, avoid: [{ x: 900, y: 10, w: 200, h: 40 }] }).markers.get(0)!.box.y).toBe(772);
    });

    it('moves along the edge as far as it takes, past several controls stacked in the corner', () => {
      const legend: Rect = { x: 0, y: 560, w: 300, h: 140 };
      const placed = placeLabels([corner(0), corner(1)], { ...options, avoid: [dock, legend] });
      const boxes = [...placed.markers.values()].map((m) => m.box);
      expect(boxes).toHaveLength(2);
      for (const box of boxes) {
        expect(intersects(box, dock) || intersects(box, legend)).toBe(false);
        expect(box.y).toBeGreaterThanOrEqual(6);
      }
      expect(overlapping(boxes)).toEqual([]);
    });

    it('moves a marker shown last frame off a control that has since appeared', () => {
      const previous: Placement = { labels: new Map(), markers: new Map([[0, { step: 0, box: corner(0).box }]]) };
      const { box } = placeLabels([corner(0)], { ...options, previous, avoid: [caption] }).markers.get(0)!;
      expect(intersects(box, caption)).toBe(false);
    });

    it('drops even a chosen link’s marker rather than put it under a control, when the controls cover its whole edge', () => {
      const wall: Rect = { x: 0, y: 0, w: 200, h: 800 };
      expect(placeLabels([corner(0, true)], { ...options, avoid: [wall] }).markers.size).toBe(0);
    });
  });
});

