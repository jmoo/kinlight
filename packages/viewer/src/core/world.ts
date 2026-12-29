import { Family } from './family.js';
import { computeLayout, type Layout, MODES, planiRadius, type TimeScale } from './layout.js';

export interface Box {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

/** One tree of the sky: who is in it and who it is hung from. */
export interface SystemSpec {
  anchor?: string | null;
  members: readonly string[];
}

/** Where one system sits in the world. */
export interface System {
  /** The person its layout is hung from. */
  root: string;
  /** Added to the system's own layout to place it in the world, the same in every mode. */
  offset: { x: number; y: number };
  scale: TimeScale;
  /** Indices of its people, in bundle order. */
  members: number[];
  /** World box holding the system and its date scales in every mode. */
  bounds: Box;
}

/** A layout of the whole sky. With one system it is exactly `computeLayout` of the family. */
export interface World extends Layout {
  systems: System[];
  /** Per person, the index of their system. */
  system: Int32Array;
}

/** No dark between two systems is narrower than this, in world units. */
const MIN_GAP = 1600;

/**
 * Lays out each system on its own, from its own members only, then sets the systems on a
 * grid in the order given, with clear dark between them. Every person must be in exactly
 * one system.
 */
export function computeWorld(family: Family, specs: readonly SystemSpec[]): World {
  if (specs.length <= 1) {
    const layout = computeLayout(family, specs[0]?.anchor ?? undefined);
    const members = layout.ids.map((_, i) => i);
    const system = { root: layout.root, offset: { x: 0, y: 0 }, scale: layout.scale, members, bounds: reach(layout, members) };
    return { ...layout, systems: [system], system: new Int32Array(layout.ids.length) };
  }

  const ids = family.people.map((p) => p.id);
  const n = ids.length;
  const index = new Map(ids.map((id, i) => [id, i]));
  const system = new Int32Array(n).fill(-1);
  const parts = specs.map((spec, s) => {
    const wanted = new Set(spec.members);
    const layout = computeLayout(new Family({ ...family.data, people: family.people.filter((p) => wanted.has(p.id)) }), spec.anchor ?? undefined);
    const members = layout.ids.map((id) => {
      const i = index.get(id)!;
      if (system[i] !== -1) throw new Error(`${id} is in two systems`);
      system[i] = s;
      return i;
    });
    return { layout, members, box: reach(layout, layout.ids.map((_, i) => i)) };
  });
  const lost = system.indexOf(-1);
  if (lost >= 0) throw new Error(`${ids[lost]} is in no system`);

  const w = Math.max(...parts.map((p) => p.box.maxX - p.box.minX));
  const h = Math.max(...parts.map((p) => p.box.maxY - p.box.minY));
  const gap = Math.max(MIN_GAP, 0.5 * Math.max(w, h));
  const cols = Math.ceil(Math.sqrt(parts.length));

  const gen = new Int32Array(n);
  const year = new Float64Array(n);
  const dated = new Uint8Array(n);
  const positions = { dome: new Float64Array(2 * n), plani: new Float64Array(2 * n), tree: new Float64Array(2 * n) };
  const systems = parts.map(({ layout, members, box }, s): System => {
    const offset = {
      x: (s % cols) * (w + gap) - (box.minX + box.maxX) / 2,
      y: Math.floor(s / cols) * (h + gap) - (box.minY + box.maxY) / 2,
    };
    members.forEach((i, j) => {
      gen[i] = layout.gen[j]!;
      year[i] = layout.year[j]!;
      dated[i] = layout.dated[j]!;
      for (const mode of MODES) {
        positions[mode][2 * i] = layout.positions[mode][2 * j]! + offset.x;
        positions[mode][2 * i + 1] = layout.positions[mode][2 * j + 1]! + offset.y;
      }
    });
    const bounds = { minX: box.minX + offset.x, minY: box.minY + offset.y, maxX: box.maxX + offset.x, maxY: box.maxY + offset.y };
    return { root: layout.root, offset, scale: layout.scale, members, bounds };
  });

  const first = systems[0]!;
  return { ids, index, root: first.root, gen, year, dated, positions, scale: first.scale, systems, system };
}

/** The box a system's own layout covers in every mode, date scales included. Never empty. */
function reach(layout: Layout, members: readonly number[]): Box {
  const { scale } = layout;
  const rim = planiRadius(scale, scale.minYear) + 80;
  const box = { minX: -rim, minY: -rim, maxX: rim, maxY: rim };
  for (const mode of MODES) {
    const xy = layout.positions[mode];
    for (const i of members) {
      box.minX = Math.min(box.minX, xy[2 * i]!);
      box.maxX = Math.max(box.maxX, xy[2 * i]!);
      box.minY = Math.min(box.minY, xy[2 * i + 1]!);
      box.maxY = Math.max(box.maxY, xy[2 * i + 1]!);
    }
  }
  return box;
}
