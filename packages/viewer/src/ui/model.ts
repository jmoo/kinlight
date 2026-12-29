import type { BundlePerson } from '@kinlight/schema';
import { type Bridge, bridges, type Constellation, readConstellations } from '../core/constellations.js';
import { Family } from '../core/family.js';
import { buildFilters, type FilterGroup } from '../core/filters.js';
import { Kinship } from '../core/kinship.js';
import { lineages } from '../core/lineage.js';
import { personName } from '../core/names.js';
import type { Loaded } from '../core/load.js';
import { bundleUrl } from '../core/paths.js';
import { type Places, placesFor } from '../core/places.js';
import { Search } from '../core/search.js';
import { computeWorld, type World } from '../core/world.js';
import type { AtlasLabel, CareLine, ParentLine, SkyScene, TieLine } from '../sky/types.js';

/** Everything derived from a loaded bundle, built once. */
export interface Model {
  loaded: Loaded;
  family: Family;
  layout: World;
  kinship: Kinship;
  /** Searches the whole sky. */
  search: Search;
  /** Per constellation, the filters its own people make; indices match `constellations`. */
  filters: FilterGroup[][];
  scene: SkyScene;
  /** At least one, in the order they are offered. Indices match `layout.systems` and `scene.systems`. */
  constellations: Constellation[];
  /** Per constellation, the bundle's places as its land shows them; indices match `constellations`. */
  places: Places[];
  /** The index of the constellation a person belongs to. */
  systemOf(id: string): number;
  /** Indices match `scene.bridges`. */
  bridges: Bridge[];
  /** Resolves a bundle path for display, or null when it is not a safe bundle path. */
  url(path: string | undefined): string | null;
}

export function buildModel(loaded: Loaded): Model {
  const family = new Family(loaded.data);
  const constellations = readConstellations(family, loaded.manifest.family);
  const layout = computeWorld(family, constellations);
  const index = layout.index;
  const systemOf = (id: string) => layout.system[index.get(id)!]!;
  const single = constellations.length === 1;
  const own = constellations.map((c) => (single ? family : new Family({ ...loaded.data, people: c.members.map((id) => family.get(id)!) })));

  const lines = new Map<string, number>();
  layout.systems.forEach((system, s) => {
    for (const [id, line] of lineages(own[s]!, system.root)) lines.set(id, line);
  });

  const parents: ParentLine[] = [];
  const ties: TieLine[] = [];
  const cares: CareLine[] = [];
  const near = (a: string, b: string) => systemOf(a) === systemOf(b);
  for (const p of family.people) {
    const child = index.get(p.id)!;
    for (const id of family.parents(p.id)) {
      if (!near(p.id, id)) continue;
      const evidence = p.parents!.find((parent) => parent.id === id)!.evidence;
      parents.push(evidence ? { child, parent: index.get(id)!, evidence } : { child, parent: index.get(id)! });
    }
    for (const m of family.partners(p.id)) if (p.id < m.id && m.ties.length && !m.past && near(p.id, m.id)) ties.push({ a: child, b: index.get(m.id)!, kind: m.kind });
    for (const c of family.carers(p.id)) if (near(p.id, c.id)) cares.push({ carer: index.get(c.id)!, ward: child, kind: c.kind });
  }
  const crossing = bridges(family, systemOf);

  const atlas: AtlasLabel[] = [];
  layout.systems.forEach((system, s) => {
    const direct = own[s]!.ancestors(system.root);
    const byLine = new Map<string, number[]>();
    for (const i of system.members) {
      const p = family.people[i]!;
      if (!p.line || !direct.has(p.id) || layout.gen[i]! < 3) continue;
      const list = byLine.get(p.line);
      if (list) list.push(i);
      else byLine.set(p.line, [i]);
    }
    atlas.push(
      ...[...byLine.entries()]
        .filter(([, members]) => members.length >= 3)
        .sort((a, b) => b[1].length - a[1].length)
        .map(([label, members]) => ({ label, members })),
    );
  });

  const scene: SkyScene = {
    stars: family.people.map((p, i) => ({
      label: personName(p, 'star'),
      briefLabel: personName(p, 'crowded'),
      light: p.light,
      living: p.living === true,
      placeholder: p.placeholder === true,
      lineage: lines.get(p.id) ?? -1,
      system: layout.system[i]!,
    })),
    parents,
    ties,
    cares,
    bridges: crossing.map((b) => ({ a: index.get(b.a)!, b: index.get(b.b)!, kind: b.kind })),
    atlas,
    systems: layout.systems.map((system, s) => ({
      title: constellations[s]!.title,
      offset: system.offset,
      scale: system.scale,
      members: system.members,
      bounds: system.bounds,
    })),
  };

  return {
    loaded,
    family,
    layout,
    kinship: new Kinship(family),
    search: new Search(family),
    filters: own.map((f) => buildFilters(f, loaded.manifest)),
    scene,
    constellations,
    places: constellations.map((c) => placesFor(loaded.data.places, c.id)),
    systemOf,
    bridges: crossing,
    url: (path) => (path ? bundleUrl(loaded.manifestUrl, path) : null),
  };
}

/** A picture to show for a person in a list: the first media entry with a thumbnail. */
export function thumbnailOf(person: BundlePerson): { path: string; title: string } | null {
  const media = person.media?.find((m) => m.thumb ?? m.src);
  return media ? { path: (media.thumb ?? media.src)!, title: media.title } : null;
}
