import { type BundleAreaPiece, type BundlePerson, type BundlePlace, EXTENT_PAD, PLACE_SPAN } from '@kinlight/schema';
import { yearOf } from './dates.js';
import { projectX, projectY, unproject, worldLength } from './geo.js';
import { ancestry, groundPlaceIds, kindOf, locatable, noteOf, type Places, placesOf } from './places.js';
import type { Box } from './world.js';
import { nearestX, type Span, WORLD, wrapX } from './wrap.js';

/** Someone whose path touches a place. */
export interface Visitor {
  id: string;
  /** The place is their own `place`, not only one of their `places`. */
  home: boolean;
  /** Their note on the place, plain text. */
  note?: string;
}

/** One polygon of a place's land, in world units. */
export interface GroundArea {
  /** Interleaved `[x0, y0, x1, y1, …]`: the outline, then any holes. Each ring ends where it starts. */
  rings: Float64Array[];
  name?: string;
  /** The land lies somewhere within this outline rather than being bounded by it. */
  approximate: boolean;
}

export interface GroundPlace {
  id: string;
  place: BundlePlace;
  /**
   * World units, from `lat` and `lon`, or else the center of the area's box. `x` and `areas` may lie
   * a whole world off their longitudes, so that the ground's places, and the pieces of one place's
   * land, stand side by side across the date line. Hazard: `x` can lie beyond the world centered on 0.
   */
  x: number;
  y: number;
  areas: GroundArea[];
  /** The nearest place this one sits `within` that is on this ground. */
  parent: string | null;
  /** The places on this ground whose `parent` this is, by name. */
  children: string[];
  /** Everyone whose path touches it, by birth year, then name, those with no birth year last. Empty for a place there only to hold others. */
  people: Visitor[];
  /** Everyone in `people` of the places inside this one, at any depth, who is not in its own; each once, by birth year, then name. Empty for a place with none inside it. */
  livesInside: string[];
  /** The world box the map shows for this place. Never narrower or shorter than `MIN_SPAN` meters of ground. */
  level: Box;
  /** The zoom, in screen pixels per world unit, from which its children are drawn apart from it: when they stand `OPEN_PX` apart, or when its level and every level inside it fit in `NEST_PX`, whichever is sooner. Infinity when it has none. */
  opens: number;
  /** The zoom from which it is drawn on its own rather than stood for by a place it sits within. 0 when it sits within none here. */
  reveal: number;
}

/** A place some path touches that cannot be put on the map: it has no `lat` and `lon` and no `area`. */
export interface Unlocated {
  id: string;
  place: BundlePlace;
  people: Visitor[];
}

/** Consecutive places on one or more paths. `a` sorts before `b`. */
export interface Leg {
  a: string;
  b: string;
  /** How many paths take it, either way. */
  count: number;
}

export interface Region {
  name: string;
  /** By name. */
  places: string[];
  /** Fits the `level` of each of its places. */
  box: Box;
}

/** One constellation's places, its people's paths, and what to show for each. */
export interface Ground {
  /** By name. */
  places: GroundPlace[];
  byId: ReadonlyMap<string, GroundPlace>;
  /** Each person with a path, in the order given, to their places: their `place` first, then their `places`, without repeats. */
  paths: ReadonlyMap<string, readonly string[]>;
  /** Most taken first. */
  web: Leg[];
  /** In the family's region order, then by name. */
  regions: Region[];
  /** The places with no `region`, by name. */
  loose: string[];
  /** By name. */
  unlocated: Unlocated[];
  /** Fits the `level` of every place. */
  box: Box;
  /** Where most of the family is: fits the `level` of every place but the far ones. The whole `box` when there are none. */
  home: Box;
  /** The places, sitting within none here, that `home` leaves out, by name. */
  far: string[];
}

/** The least ground, in meters, a level shows across and down. */
export const MIN_SPAN = 500;
/** Once a place and the places inside it stand this many screen pixels apart, those are drawn on their own, if they were not already. */
export const OPEN_PX = 16;
/** A place within this many meters of the family's middle is never far. */
export const HOME_METERS = 300_000;
/** A place is far when it lies farther from the family's middle than `HOME_METERS` and than this many times the distance within which half the lives lie. */
export const HOME_SPREAD = 4;
/** A home wider and taller than this share of the whole ground is the whole ground. */
export const HOME_SHARE = 0.5;
/**
 * The fewest screen pixels, across or down, a level is fitted into: the map above an open panel on a narrow phone.
 * Fitted into this many, a place's level shows it on its own and shows the places inside it.
 */
export const NEST_PX = 120;
/** A place inside another has a level at most this share of its parent's level, across and down. */
export const NEST_SHARE = 0.5;

function projectPiece(piece: BundleAreaPiece): GroundArea {
  const rings = piece.rings.map((ring) => {
    const out = new Float64Array(ring.length * 2);
    ring.forEach(([lon, lat], i) => {
      out[2 * i] = projectX(lon);
      out[2 * i + 1] = projectY(lat);
    });
    return out;
  });
  return { rings, ...(piece.name !== undefined && { name: piece.name }), approximate: piece.approximate === true };
}

const EMPTY: Box = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };

function union(a: Box, b: Box): Box {
  return { minX: Math.min(a.minX, b.minX), minY: Math.min(a.minY, b.minY), maxX: Math.max(a.maxX, b.maxX), maxY: Math.max(a.maxY, b.maxY) };
}

function areaBox(areas: readonly GroundArea[]): Box {
  let box = EMPTY;
  for (const area of areas) {
    const outline = area.rings[0]!;
    for (let i = 0; i < outline.length; i += 2) box = union(box, { minX: outline[i]!, minY: outline[i + 1]!, maxX: outline[i]!, maxY: outline[i + 1]! });
  }
  return box;
}

function pad(box: Box): Box {
  const m = EXTENT_PAD * Math.max(box.maxX - box.minX, box.maxY - box.minY);
  return { minX: box.minX - m, minY: box.minY - m, maxX: box.maxX + m, maxY: box.maxY + m };
}

/** The least distance between any two of these places, in world units. */
function closest(places: readonly GroundPlace[]): number {
  let best = Infinity;
  for (let i = 0; i < places.length; i++)
    for (let j = i + 1; j < places.length; j++) best = Math.min(best, Math.hypot(places[i]!.x - places[j]!.x, places[i]!.y - places[j]!.y));
  return best;
}

/** A box `meters` of ground across and down, centered on a world point. */
function around(x: number, y: number, meters: number): Box {
  const half = worldLength(meters, unproject(x, y).lat) / 2;
  return { minX: x - half, minY: y - half, maxX: x + half, maxY: y + half };
}

/** The box grown about its center to at least `MIN_SPAN` meters of ground each way. */
function atLeast(box: Box): Box {
  const x = (box.minX + box.maxX) / 2;
  const y = (box.minY + box.maxY) / 2;
  const least = around(x, y, MIN_SPAN);
  const halfW = Math.max(box.maxX - box.minX, least.maxX - least.minX) / 2;
  const halfH = Math.max(box.maxY - box.minY, least.maxY - least.minY) / 2;
  return { minX: x - halfW, minY: y - halfH, maxX: x + halfW, maxY: y + halfH };
}

function located(place: BundlePlace): { x: number; y: number; areas: GroundArea[] } | null {
  const areas = joined((place.area ?? []).map(projectPiece));
  const box = areaBox(areas);
  const middle = (box.minX + box.maxX) / 2;
  if (place.lat !== undefined && place.lon !== undefined) {
    const x = projectX(place.lon);
    return { x, y: projectY(place.lat), areas: areas.length ? movedEast(areas, nearestX(middle, x) - middle) : areas };
  }
  return areas.length ? { x: middle, y: (box.minY + box.maxY) / 2, areas } : null;
}

/** Moves each of these stretches of the world, given by its western end, by whole worlds so that together they span as little as they can. */
function gathered(spans: readonly Span[]): (x: number) => number {
  const sorted = spans.map(({ minX, maxX }) => ({ west: wrapX(minX), east: wrapX(minX) + maxX - minX })).sort((a, b) => a.west - b.west);
  let start = sorted[0]!.west;
  let widest = -Infinity;
  let reached = Math.max(...sorted.map((s) => s.east)) - WORLD;
  for (const { west, east } of sorted) {
    if (west - reached > widest) [start, widest] = [west, west - reached];
    reached = Math.max(reached, east);
  }
  return (x) => wrapX(x) + (wrapX(x) < start ? WORLD : 0);
}

/** The pieces of one place's land side by side: land that crosses the date line is written as a piece on either side of it. */
function joined(areas: readonly GroundArea[]): GroundArea[] {
  if (areas.length < 2) return [...areas];
  const boxes = areas.map((area) => areaBox([area]));
  const gather = gathered(boxes);
  return areas.flatMap((area, i) => movedEast([area], gather(boxes[i]!.minX) - boxes[i]!.minX));
}

/** Areas moved `dx` world units east. */
function movedEast(areas: readonly GroundArea[], dx: number): GroundArea[] {
  if (!dx) return [...areas];
  return areas.map((area) => ({ ...area, rings: area.rings.map((ring) => ring.map((v, i) => (i % 2 ? v : v + dx))) }));
}

/** The value at which half the weight lies on either side; midway between two values that split it exactly. */
function weightedMedian(items: readonly { value: number; weight: number }[]): number {
  const sorted = [...items].sort((a, b) => a.value - b.value);
  const total = sorted.reduce((sum, item) => sum + item.weight, 0);
  let below = 0;
  for (const [i, item] of sorted.entries()) {
    below += item.weight;
    if (2 * below === total) return (item.value + sorted[i + 1]!.value) / 2;
    if (2 * below > total) return item.value;
  }
  throw new Error('no weight');
}

/**
 * The places sitting within none here that lie far from where most of the family is. Each counts
 * once for every life that touches it or a place within it.
 */
function farPlaces(places: readonly GroundPlace[], topOf: (gp: GroundPlace) => GroundPlace): Set<string> {
  const lives = new Map<GroundPlace, Set<string>>();
  for (const gp of places) {
    const top = topOf(gp);
    const set = lives.get(top) ?? lives.set(top, new Set()).get(top)!;
    for (const v of gp.people) set.add(v.id);
  }
  const tops = [...lives].map(([gp, set]) => ({ gp, weight: set.size }));
  const x = weightedMedian(tops.map((t) => ({ value: t.gp.x, weight: t.weight })));
  const y = weightedMedian(tops.map((t) => ({ value: t.gp.y, weight: t.weight })));
  const away = tops.map((t) => ({ id: t.gp.id, value: Math.hypot(t.gp.x - x, t.gp.y - y), weight: t.weight }));
  const reach = Math.max(HOME_SPREAD * weightedMedian(away), worldLength(HOME_METERS, unproject(x, y).lat));
  return new Set(away.filter((a) => a.value > reach).map((a) => a.id));
}

const byName = (places: Places) => (a: string, b: string) => places[a]!.name.localeCompare(places[b]!.name) || (a < b ? -1 : a > b ? 1 : 0);

/**
 * The ground of one constellation: `people` are its published people, `places` the bundle's,
 * `regions` the family's region order. Null when no one has a place that can be put on the map.
 */
export function buildGround(people: readonly BundlePerson[], places: Places, regions: readonly string[] = []): Ground | null {
  const order = byName(places);
  const paths = new Map<string, string[]>();
  const visitors = new Map<string, Visitor[]>();
  const unlocatedIds = new Set<string>();
  for (const person of people) {
    const ids = placesOf(person, places);
    for (const id of ids) {
      const list = visitors.get(id) ?? visitors.set(id, []).get(id)!;
      const note = noteOf(person, id);
      list.push({ id: person.id, home: id === person.place, ...(note !== undefined && { note }) });
      if (!locatable(places[id])) unlocatedIds.add(id);
    }
    const path = ids.filter((id) => locatable(places[id]));
    if (path.length) paths.set(person.id, path);
  }
  if (!paths.size) return null;

  const rank = new Map(people.map((p, i) => [p.id, { year: p.born ? yearOf(p.born) : Infinity, name: p.name, i }]));
  const byBirth = (a: string, b: string) => {
    const x = rank.get(a)!;
    const y = rank.get(b)!;
    return x.year === y.year ? x.name.localeCompare(y.name) || x.i - y.i : x.year < y.year ? -1 : 1;
  };
  for (const list of visitors.values()) list.sort((a, b) => byBirth(a.id, b.id));

  const onGround = groundPlaceIds(people, places);

  const spots = new Map([...onGround].sort(order).map((id) => [id, located(places[id]!)!]));
  const gather = gathered([...spots.values()].map(({ x }) => ({ minX: x, maxX: x })));

  const byId = new Map<string, GroundPlace>();
  for (const [id, spot] of spots) {
    const place = places[id]!;
    const { y } = spot;
    const x = gather(spot.x);
    const dx = x - spot.x;
    const areas = movedEast(spot.areas, dx);
    const { ancestors, cyclic } = ancestry(id, places);
    const parent = cyclic ? null : (ancestors.find((up) => onGround.has(up)) ?? null);
    byId.set(id, { id, place, x, y, areas, parent, children: [], people: visitors.get(id) ?? [], livesInside: [], level: EMPTY, opens: Infinity, reveal: 0 });
  }
  for (const gp of byId.values()) if (gp.parent) byId.get(gp.parent)!.children.push(gp.id);
  const below = (gp: GroundPlace, into: Set<string>): Set<string> => {
    for (const child of gp.children.map((c) => byId.get(c)!)) {
      for (const v of child.people) into.add(v.id);
      below(child, into);
    }
    return into;
  };
  for (const gp of byId.values()) {
    const own = new Set(gp.people.map((v) => v.id));
    gp.livesInside = [...below(gp, new Set())].filter((id) => !own.has(id)).sort(byBirth);
  }
  const gap = new Map([...byId.values()].map((gp) => [gp, closest([gp, ...gp.children.map((c) => byId.get(c)!)])]));

  const footprint = (gp: GroundPlace): Box => (gp.areas.length ? areaBox(gp.areas) : { minX: gp.x, minY: gp.y, maxX: gp.x, maxY: gp.y });
  const own = (gp: GroundPlace): Box => {
    const kind = around(gp.x, gp.y, PLACE_SPAN[kindOf(gp.place)]);
    if (!gp.parent) return kind;
    const parent = levelOf(byId.get(gp.parent)!);
    const fitted = (NEST_PX / OPEN_PX) * gap.get(gp)!;
    const least = around(gp.x, gp.y, MIN_SPAN);
    // Places too close for even the closest level to draw apart do not narrow it.
    const apart = fitted < least.maxX - least.minX ? Infinity : fitted;
    const half = Math.min(kind.maxX - kind.minX, apart, NEST_SHARE * Math.min(parent.maxX - parent.minX, parent.maxY - parent.minY)) / 2;
    return { minX: gp.x - half, minY: gp.y - half, maxX: gp.x + half, maxY: gp.y + half };
  };
  const level = (gp: GroundPlace): Box => {
    if (gp.areas.length) return pad(footprint(gp));
    if (!gp.children.length) return own(gp);
    return union(own(gp), pad(gp.children.reduce((box, child) => union(box, footprint(byId.get(child)!)), footprint(gp))));
  };
  const levels = new Map<GroundPlace, Box>();
  const levelOf = (gp: GroundPlace): Box => levels.get(gp) ?? levels.set(gp, atLeast(level(gp))).get(gp)!;
  for (const gp of byId.values()) gp.level = levelOf(gp);

  const across = (box: Box) => Math.max(box.maxX - box.minX, box.maxY - box.minY);
  const reach = (gp: GroundPlace): number => Math.max(across(gp.level), ...gp.children.map((child) => reach(byId.get(child)!)));
  for (const gp of byId.values()) if (gp.children.length) gp.opens = Math.min(OPEN_PX / gap.get(gp)!, NEST_PX / reach(gp));
  const revealOf = (gp: GroundPlace): number => (gp.parent ? Math.max(revealOf(byId.get(gp.parent)!), byId.get(gp.parent)!.opens) : 0);
  for (const gp of byId.values()) gp.reveal = revealOf(gp);
  const groundPlaces = [...byId.values()];

  const web = legsOf(paths.values());

  const grouped = new Map<string, string[]>();
  const loose: string[] = [];
  for (const gp of groundPlaces) {
    const region = gp.place.region;
    if (region === undefined) loose.push(gp.id);
    else (grouped.get(region) ?? grouped.set(region, []).get(region)!).push(gp.id);
  }
  const regionRank = (r: string) => {
    const i = regions.indexOf(r);
    return i < 0 ? Infinity : i;
  };
  const fit = (ids: readonly string[]) => ids.reduce((box, id) => union(box, byId.get(id)!.level), EMPTY);
  const box = fit(groundPlaces.map((gp) => gp.id));
  const topOf = (gp: GroundPlace): GroundPlace => (gp.parent ? topOf(byId.get(gp.parent)!) : gp);
  const far = farPlaces(groundPlaces, topOf);
  let home = far.size ? fit(groundPlaces.filter((gp) => !far.has(topOf(gp).id)).map((gp) => gp.id)) : box;
  const share = (span: (b: Box) => number) => span(home) / span(box) > HOME_SHARE;
  if (share((b) => b.maxX - b.minX) && share((b) => b.maxY - b.minY)) {
    home = box;
    far.clear();
  }

  return {
    places: groundPlaces,
    byId,
    paths,
    web,
    regions: [...grouped.entries()]
      .sort(([a], [b]) => regionRank(a) - regionRank(b) || a.localeCompare(b))
      .map(([name, ids]) => ({ name, places: ids, box: fit(ids) })),
    loose,
    unlocated: [...unlocatedIds].sort(order).map((id) => ({ id, place: places[id]!, people: visitors.get(id)! })),
    box,
    home,
    far: [...far].sort(order),
  };
}

/** The place drawn for `id` at zoom `k`: itself once revealed, else the nearest place it sits within that is. */
export function standIn(ground: Ground, id: string, k: number): string {
  let gp = ground.byId.get(id)!;
  while (gp.reveal > k && gp.parent) gp = ground.byId.get(gp.parent)!;
  return gp.id;
}

/** A path as drawn at zoom `k`: each place by its stand-in, consecutive repeats merged. */
export function pathAt(ground: Ground, path: readonly string[], k: number): string[] {
  const out: string[] = [];
  for (const id of path) {
    const shown = standIn(ground, id, k);
    if (out[out.length - 1] !== shown) out.push(shown);
  }
  return out;
}

const byUse = (x: Leg, y: Leg) => y.count - x.count || (x.a < y.a ? -1 : x.a > y.a ? 1 : x.b < y.b ? -1 : x.b > y.b ? 1 : 0);

/** Adds `count` to the leg between `x` and `y`, unless they are one place. */
function addLeg(legs: Map<string, Leg>, x: string, y: string, count: number): void {
  if (x === y) return;
  const [a, b] = x < y ? [x, y] : [y, x];
  const key = `${a}\u0000${b}`;
  const leg = legs.get(key);
  if (leg) leg.count += count;
  else legs.set(key, { a, b, count });
}

/** The legs between consecutive places of these paths, merged, most taken first. */
export function legsOf(paths: Iterable<readonly string[]>): Leg[] {
  const legs = new Map<string, Leg>();
  for (const path of paths) for (let i = 1; i < path.length; i++) addLeg(legs, path[i - 1]!, path[i]!, 1);
  return [...legs.values()].sort(byUse);
}

/** `legs`, the whole web unless given, as drawn at zoom `k`: legs between stand-ins, those sharing ends merged with their counts summed, those inside one place left out. Most taken first. */
export function webAt(ground: Ground, k: number, legs: readonly Leg[] = ground.web): Leg[] {
  const merged = new Map<string, Leg>();
  for (const leg of legs) addLeg(merged, standIn(ground, leg.a, k), standIn(ground, leg.b, k), leg.count);
  return [...merged.values()].sort(byUse);
}

/** The way down to a place: its region, if it has one here, then the places it sits within, outermost first, ending with it. */
export function trailOf(ground: Ground, id: string): { region: Region | null; places: string[] } {
  const places: string[] = [];
  for (let at: string | null = id; at; at = ground.byId.get(at)!.parent) places.unshift(at);
  const name = ground.byId.get(id)!.place.region;
  return { region: ground.regions.find((r) => r.name === name) ?? null, places };
}
