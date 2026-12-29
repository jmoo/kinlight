import { yearOf } from './dates.js';
import type { Family } from './family.js';
import { bestConnected, components, generations } from './generations.js';
import { jitter } from './random.js';
import { relax } from './relax.js';
import { tree, TREE_SEP } from './tree.js';

export type Mode = 'dome' | 'plani' | 'tree';
export const MODES: readonly Mode[] = ['dome', 'plani', 'tree'];

/** World units. No two stars in any mode end closer than this. */
export const MIN_DISTANCE = 44;
/** The spacing aimed for between neighbours along a generation. */
const SEP = 58;
/** Stars in the dome stay above the horizon: world y at most this. */
const DOME_FLOOR = -40;
/** The youngest row of the tree sits here: world y. */
const TREE_FLOOR = -40;
/** Clear space between one group's tree and the next. */
const TREE_GAP = 3 * TREE_SEP;
/** A crowded generation is scattered through a band this many rows deep per row it needs, rather than on one wide arc. */
const ROW = 52;
/** Clear space between one generation's outermost band and the next one's innermost. */
const RING_GAP = 64;
const YEARS_PER_GENERATION = 30;

export interface Layout {
  /** In bundle order. */
  ids: string[];
  index: Map<string, number>;
  /** The person the main sky is hung from. Never shown. */
  root: string;
  /** Generation relative to the root of the person's own group: 0 the root, 1 parents, -1 children. */
  gen: Int32Array;
  /** Estimated year of birth. */
  year: Float64Array;
  /** 1 when `year` is a recorded birth year. */
  dated: Uint8Array;
  /** x,y pairs in world units, y growing downward, per mode. */
  positions: Record<Mode, Float64Array>;
  scale: TimeScale;
}

/** What the planisphere needs to turn a year into a distance. */
export interface TimeScale {
  /** The year at the centre of the planisphere. */
  ref: number;
  /** Grows with the size of the family so a large family is not packed tighter. */
  stretch: number;
  minYear: number;
  maxYear: number;
}

const age = (scale: TimeScale, year: number, exponent: number) =>
  1060 * scale.stretch * Math.pow(Math.max(0, scale.ref - year) / 460, exponent);

/** Distance from the planisphere's centre for a year. */
export const planiRadius = (scale: TimeScale, year: number) => age(scale, year, 0.62);

interface Seat {
  x: number;
  y: number;
  mobility: number;
}

export function computeLayout(family: Family, anchor?: string): Layout {
  const ids = family.people.map((p) => p.id);
  const n = ids.length;
  const index = new Map(ids.map((id, i) => [id, i]));
  const gen = new Int32Array(n);
  const seats = new Map<string, Seat>();

  const groups = components(family);
  if (anchor && family.has(anchor)) {
    const at = groups.findIndex((g) => g.includes(anchor));
    if (at > 0) groups.unshift(...groups.splice(at, 1));
  }
  let root = '';
  let outer = 0;
  const lesser: { seats: Map<string, Seat>; box: Box }[] = [];
  const trees: { group: string[]; gens: Map<string, number> }[] = [];
  groups.forEach((group, g) => {
    const groupRoot = g === 0 && anchor && family.has(anchor) ? anchor : bestConnected(family, group);
    if (g === 0) root = groupRoot;
    const gens = generations(family, groupRoot);
    for (const id of group) gen[index.get(id)!] = gens.get(id) ?? 0;
    trees.push({ group, gens });
    const placed = dome(family, group, groupRoot, gens);
    if (g === 0) {
      for (const [id, s] of placed) {
        seats.set(id, s);
        outer = Math.max(outer, Math.hypot(s.x, s.y));
      }
    } else {
      lesser.push({ seats: placed, box: bounds(placed.values()) });
    }
  });
  placeAround(lesser, outer, seats);

  const dxy = new Float64Array(2 * n);
  const mobility = new Float32Array(n);
  ids.forEach((id, i) => {
    const s = seats.get(id)!;
    dxy[2 * i] = s.x;
    dxy[2 * i + 1] = s.y;
    mobility[i] = s.mobility;
  });
  relax(dxy, mobility, ids, { min: MIN_DISTANCE, maxY: DOME_FLOOR });

  const { year, dated } = estimateYears(family, ids, gen);
  let minYear = Infinity;
  let maxYear = -Infinity;
  for (const y of year) {
    minYear = Math.min(minYear, y);
    maxYear = Math.max(maxYear, y);
  }
  if (!n) minYear = maxYear = 2000;
  const scale: TimeScale = {
    ref: Math.max(2060, Math.ceil(maxYear) + 40),
    stretch: Math.max(1, Math.sqrt(n / 150)),
    minYear,
    maxYear,
  };

  const pxy = new Float64Array(2 * n);
  const txy = new Float64Array(2 * n);
  const lanes = new Float64Array(n);
  const even = new Float32Array(n).fill(1);
  ids.forEach((id, i) => {
    const theta = Math.atan2(-dxy[2 * i + 1]!, dxy[2 * i]!);
    const lane = (1 - theta / Math.PI - 0.075) / 0.85;
    const sure = dated[i] === 1;
    const phi = Math.PI / 2 + 2 * Math.PI * lane + (sure ? 0 : jitter(id, 'a') * 0.03);
    const r = planiRadius(scale, year[i]!) + jitter(id, 'r') * (sure ? 10 : 30);
    pxy[2 * i] = r * Math.cos(phi);
    pxy[2 * i + 1] = r * Math.sin(phi);
    lanes[i] = lane;
  });
  relax(pxy, even, ids, { min: MIN_DISTANCE });

  let edge = 0;
  trees.forEach(({ group, gens }, g) => {
    const placed = tree(family, group, gens, (id) => lanes[index.get(id)!]!);
    let half = 0;
    for (const s of placed.values()) half = Math.max(half, Math.abs(s.x));
    const cx = g === 0 ? 0 : edge + TREE_GAP + half;
    edge = cx + half;
    for (const [id, s] of placed) {
      const i = index.get(id)!;
      txy[2 * i] = cx + s.x;
      txy[2 * i + 1] = TREE_FLOOR + s.y;
    }
  });

  return { ids, index, root, gen, year, dated, positions: { dome: dxy, plani: pxy, tree: txy }, scale };
}

const fanAngle = (lt: number) => Math.PI * (1 - (0.075 + 0.85 * lt));

function ringBase(g: number): number {
  return g <= 3 ? 440 + 120 * g : 800 + 96 * (g - 3);
}

/**
 * One connected group on the dome. The root's ancestors fan out by pedigree, father's side
 * to the left; everyone else is seated on their generation beside the relatives that
 * connect them, then scattered so nothing reads as an arc.
 */
function dome(family: Family, group: readonly string[], root: string, gens: Map<string, number>): Map<string, Seat> {
  const lt = new Map<string, number>();
  const weight = new Map<string, number>();
  const weigh = (id: string): number => {
    const known = weight.get(id);
    if (known !== undefined) return known;
    weight.set(id, 1);
    const w = Math.max(1, family.parents(id).reduce((s, p) => s + weigh(p), 0));
    weight.set(id, w);
    return w;
  };
  weigh(root);
  const span = (id: string, a: number, b: number) => {
    if (lt.has(id)) return;
    lt.set(id, (a + b) / 2);
    const parents = family.parents(id).filter((p) => !lt.has(p));
    if (!parents.length) return;
    const ws = parents.map((p) => Math.pow(weigh(p), 0.72));
    const total = ws.reduce((s, w) => s + w, 0);
    let at = a;
    parents.forEach((p, i) => {
      const next = at + ((b - a) * ws[i]!) / total;
      span(p, at, next);
      at = next;
    });
  };
  span(root, 0, 1);

  const home = new Map<string, number>();
  for (const [id, t] of lt) home.set(id, fanAngle(t));
  let frontier = [...lt.keys()];
  while (frontier.length) {
    const candidates: string[] = [];
    const queued = new Set<string>();
    for (const id of frontier)
      for (const nb of family.neighbours(id))
        if (!home.has(nb) && !queued.has(nb) && gens.has(nb)) {
          queued.add(nb);
          candidates.push(nb);
        }
    const angles = candidates.map((id) => {
      let sum = 0;
      let total = 0;
      const take = (other: string, w: number) => {
        const t = home.get(other);
        if (t !== undefined) {
          sum += t * w;
          total += w;
        }
      };
      for (const p of family.parents(id)) take(p, 3);
      for (const m of family.partners(id)) take(m.id, 2);
      for (const c of family.children(id)) take(c, 1);
      for (const c of family.carers(id)) take(c.id, 2);
      for (const c of family.raised(id)) take(c.id, 1);
      return total ? sum / total : Math.PI / 2;
    });
    candidates.forEach((id, i) => home.set(id, angles[i]!));
    frontier = candidates;
  }

  const rings = new Map<number, string[]>();
  for (const id of group) {
    const g = gens.get(id) ?? 0;
    const ring = rings.get(g);
    if (ring) ring.push(id);
    else rings.set(g, [id]);
  }
  const levels = [...rings.keys()].sort((a, b) => a - b);
  const radius = new Map<number, number>();
  const rows = new Map<number, number>();
  const shift = Math.max(0, 140 - ringBase(levels[0] ?? 0));
  const rowsAt = (n: number, r: number) => Math.max(1, Math.ceil((n * SEP) / (Math.PI * 0.85 * r)));
  let outer = -Infinity;
  for (const g of levels) {
    const n = rings.get(g)!.length;
    let r = Math.max(ringBase(g) + shift, outer + RING_GAP + ROW / 2);
    r = Math.max(r, outer + RING_GAP + (rowsAt(n, r) * ROW) / 2);
    const count = rowsAt(n, r);
    radius.set(g, r);
    rows.set(g, count);
    outer = r + (count * ROW) / 2;
  }

  const seats = new Map<string, Seat>();
  for (const g of levels) {
    const r = radius.get(g)!;
    const bands = rows.get(g)!;
    const d = SEP / r;
    for (const s of seatRing(family, rings.get(g)!, g, d / bands, lt, home)) {
      const loose = g <= 2 && !s.fixed;
      let rr = r + (bands > 1 ? (jitter(s.id, 'band') * bands * ROW) / 2 : 0);
      let th = s.theta;
      if (bands > 1) {
        th += (jitter(s.id, 'a') * d * 0.5) / bands;
      } else if (loose) {
        const household = `h${g}:${Math.round(s.centre * 500)}`;
        rr += jitter(household, 'R') * 38 + jitter(s.id, 'r') * 30;
        th += jitter(household, 'A') * d * 0.25 + jitter(s.id, 'a') * d * 0.36;
      } else {
        rr += jitter(s.id, 'r') * 30;
        if (!s.fixed) th += jitter(s.id, 'a') * d * 0.35;
      }
      seats.set(s.id, { x: rr * Math.cos(th), y: -rr * Math.sin(th), mobility: s.fixed ? 0.15 : loose ? 1 : 0.5 });
    }
  }
  return seats;
}

interface Slot {
  id: string;
  theta: number;
  fixed: boolean;
  /** The angle of the household the slot belongs to. */
  centre: number;
  /** Position within the household, centred on its anchor. */
  offset: number;
}

/** Angles along one generation: households kept together, partners beside each other. */
function seatRing(
  family: Family,
  ring: readonly string[],
  g: number,
  d: number,
  lt: Map<string, number>,
  home: Map<string, number>,
): Slot[] {
  const onRing = new Set(ring);
  const want = new Map<string, number>();
  const fixed = new Set<string>();
  for (const id of ring) {
    const t = lt.get(id);
    if (t === undefined) continue;
    const a = fanAngle(t);
    if (g >= 2) {
      want.set(id, a);
      fixed.add(id);
    } else {
      want.set(id, Math.PI / 2 + (a - Math.PI / 2) * 0.34);
    }
  }

  const rooted = (id: string) => family.parents(id).length > 0 || fixed.has(id);
  const attached = new Map<string, string[]>();
  const placed = new Set<string>();
  for (const id of ring) {
    if (rooted(id)) continue;
    const host = family.partners(id).find((m) => onRing.has(m.id) && rooted(m.id));
    if (host) {
      const list = attached.get(host.id);
      if (list) list.push(id);
      else attached.set(host.id, [id]);
      placed.add(id);
    }
  }

  const households: string[][] = [];
  const byParents = new Map<string, string[]>();
  for (const id of ring) {
    if (placed.has(id)) continue;
    const parents = family.parents(id);
    if (parents.length) {
      const key = parents.join('+');
      const list = byParents.get(key);
      if (list) list.push(id);
      else {
        const fresh = [id];
        byParents.set(key, fresh);
        households.push(fresh);
      }
    } else if (fixed.has(id)) {
      households.push([id]);
    } else {
      const mate = family.partners(id).find((m) => onRing.has(m.id) && !placed.has(m.id) && !rooted(m.id));
      placed.add(id);
      if (mate) {
        placed.add(mate.id);
        households.push([id, mate.id]);
      } else {
        households.push([id]);
      }
    }
  }

  const slots: Slot[] = [];
  for (const members of households) {
    members.sort(family.siblingOrder);
    const line: string[] = [];
    members.forEach((id, i) => {
      const spouses = attached.get(id) ?? [];
      if (i === 0) line.push(...spouses, id);
      else line.push(id, ...spouses);
    });
    const anchorAt = line.findIndex((id) => want.has(id));
    const base =
      anchorAt >= 0 ? want.get(line[anchorAt]!)! : line.reduce((s, id) => s + (home.get(id) ?? Math.PI / 2), 0) / line.length;
    const j0 = anchorAt >= 0 ? anchorAt : (line.length - 1) / 2;
    line.forEach((id, j) => {
      const isFixed = fixed.has(id);
      slots.push({
        id,
        theta: want.get(id) ?? base - (j - j0) * d,
        fixed: isFixed,
        centre: isFixed ? want.get(id)! : base,
        offset: isFixed ? 0 : j - j0,
      });
    });
  }

  slots.sort((a, b) => b.centre - a.centre || a.offset - b.offset || b.theta - a.theta || (a.id < b.id ? -1 : 1));
  for (let pass = 0; pass < 400; pass++) {
    let moved = false;
    for (let i = 1; i < slots.length; i++) {
      const a = slots[i - 1]!;
      const b = slots[i]!;
      const gap = a.theta - b.theta;
      if (gap >= d - 1e-5) continue;
      const push = d - gap;
      const wa = a.fixed ? 0.05 : 1;
      const wb = b.fixed ? 0.05 : 1;
      a.theta += (push * wa) / (wa + wb);
      b.theta -= (push * wb) / (wa + wb);
      moved = true;
    }
    if (!moved) break;
  }
  if (slots.length > 1 && !slots.some((s) => s.fixed)) {
    const first = slots[0]!.theta;
    const last = slots[slots.length - 1]!.theta;
    if (first - last > 2) {
      const sh = Math.PI / 2 - (first + last) / 2;
      for (const s of slots) s.theta += sh;
    }
  }
  return slots;
}

interface Box {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

function bounds(seats: Iterable<Seat>): Box {
  const box = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
  for (const s of seats) {
    box.minX = Math.min(box.minX, s.x);
    box.minY = Math.min(box.minY, s.y);
    box.maxX = Math.max(box.maxX, s.x);
    box.maxY = Math.max(box.maxY, s.y);
  }
  return box;
}

/** Sets smaller groups around the edge of the main sky, alternating left and right, low first. */
function placeAround(groups: { seats: Map<string, Seat>; box: Box }[], outer: number, into: Map<string, Seat>): void {
  const GAP = 90;
  let band = outer + GAP * 2;
  let left = Math.PI - 0.08;
  let right = 0.08;
  let widest = 0;
  groups.forEach((g, i) => {
    const w = g.box.maxX - g.box.minX;
    const h = g.box.maxY - g.box.minY;
    const half = Math.hypot(w, h) / 2 + GAP / 2;
    const r = band + half;
    const step = (2 * half) / r;
    const onLeft = i % 2 === 0;
    let theta = onLeft ? left - step / 2 : right + step / 2;
    if (onLeft ? theta < Math.PI / 2 : theta > Math.PI / 2) {
      band += 2 * widest + GAP;
      widest = 0;
      left = Math.PI - 0.08;
      right = 0.08;
      theta = onLeft ? left - step / 2 : right + step / 2;
    }
    if (onLeft) left -= step;
    else right += step;
    widest = Math.max(widest, half);
    const cx = r * Math.cos(theta);
    const cy = Math.min(-r * Math.sin(theta), DOME_FLOOR - h / 2);
    const ox = cx - (g.box.minX + g.box.maxX) / 2;
    const oy = cy - (g.box.minY + g.box.maxY) / 2;
    for (const [id, s] of g.seats) into.set(id, { ...s, x: s.x + ox, y: s.y + oy });
  });
}

/**
 * A birth year for everyone: recorded, or from a death year, or from the nearest relatives
 * with one, or failing all that from the generation.
 */
function estimateYears(family: Family, ids: readonly string[], gen: Int32Array): { year: Float64Array; dated: Uint8Array } {
  const n = ids.length;
  const index = new Map(ids.map((id, i) => [id, i]));
  const year = new Float64Array(n).fill(NaN);
  const dated = new Uint8Array(n);
  ids.forEach((id, i) => {
    const p = family.get(id)!;
    if (p.born) {
      year[i] = yearOf(p.born);
      dated[i] = 1;
    } else if (p.died) {
      year[i] = yearOf(p.died) - 60;
    }
  });
  const at = (snapshot: Float64Array, id: string) => snapshot[index.get(id)!]!;
  for (let pass = 0; pass < 64; pass++) {
    const snapshot = year.slice();
    let changed = false;
    ids.forEach((id, i) => {
      if (!Number.isNaN(snapshot[i]!)) return;
      const fromParents = family.parents(id).map((p) => at(snapshot, p)).filter((y) => !Number.isNaN(y));
      const fromChildren = family.children(id).map((c) => at(snapshot, c)).filter((y) => !Number.isNaN(y));
      const fromPartners = family.partners(id).map((m) => at(snapshot, m.id)).filter((y) => !Number.isNaN(y));
      const fromCarers = family.carers(id).map((c) => at(snapshot, c.id)).filter((y) => !Number.isNaN(y));
      const fromRaised = family.raised(id).map((c) => at(snapshot, c.id)).filter((y) => !Number.isNaN(y));
      let y = NaN;
      if (fromParents.length) y = Math.max(...fromParents) + YEARS_PER_GENERATION;
      else if (fromChildren.length) y = Math.min(...fromChildren) - YEARS_PER_GENERATION;
      else if (fromPartners.length) y = fromPartners.reduce((s, v) => s + v, 0) / fromPartners.length;
      else if (fromCarers.length) y = Math.max(...fromCarers) + YEARS_PER_GENERATION;
      else if (fromRaised.length) y = Math.min(...fromRaised) - YEARS_PER_GENERATION;
      if (!Number.isNaN(y)) {
        year[i] = y;
        changed = true;
      }
    });
    if (!changed) break;
  }
  const offsets: number[] = [];
  ids.forEach((_, i) => {
    if (!Number.isNaN(year[i]!)) offsets.push(year[i]! + YEARS_PER_GENERATION * gen[i]!);
  });
  offsets.sort((a, b) => a - b);
  const centre = offsets.length ? offsets[offsets.length >> 1]! : 1990;
  ids.forEach((_, i) => {
    if (Number.isNaN(year[i]!)) year[i] = centre - YEARS_PER_GENERATION * gen[i]!;
  });
  return { year, dated };
}
