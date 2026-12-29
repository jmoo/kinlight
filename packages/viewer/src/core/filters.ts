import type { BundleManifest } from '@kinlight/schema';
import type { Family } from './family.js';
import { lookup } from './places.js';

export interface Filter {
  /** Stable across loads of the same bundle: `tag:ww2`, `region:Hudson Valley`, `place:hyde-park`, `line:Roosevelt`, `living`. */
  key: string;
  label: string;
  ids: ReadonlySet<string>;
}

export interface FilterGroup {
  label: string;
  filters: Filter[];
}

/** The group of tags that name none. */
const UNGROUPED = 'Threads';

const byLabel = (a: { label: string }, b: { label: string }) => a.label.localeCompare(b.label);

/**
 * Tags grouped by their `group`, those without one under "Threads", which comes last unless the
 * family has a group of that name; places grouped by
 * region in the family's region order, family lines by size, and the living. Filters
 * nobody matches are left out.
 */
export function buildFilters(family: Family, manifest: Pick<BundleManifest, 'family'>): FilterGroup[] {
  const { places, tags } = family.data;
  const groups: FilterGroup[] = [];

  const tagged = new Map<string, Set<string>>();
  const placed = new Map<string, Set<string>>();
  const lined = new Map<string, Set<string>>();
  const add = (map: Map<string, Set<string>>, key: string, id: string) => {
    const set = map.get(key);
    if (set) set.add(id);
    else map.set(key, new Set([id]));
  };
  for (const p of family.people) {
    for (const t of p.tags ?? []) add(tagged, t, p.id);
    if (p.place && lookup(places, p.place)) add(placed, p.place, p.id);
    if (p.line) add(lined, p.line, p.id);
  }

  const tagGroups = new Map<string, { order: number; own: boolean; filters: (Filter & { order: number })[] }>();
  for (const [id, ids] of tagged) {
    const tag = Object.hasOwn(tags, id) ? tags[id] : undefined;
    const name = tag?.group ?? UNGROUPED;
    const order = tag?.order ?? Infinity;
    const group = tagGroups.get(name) ?? { order: Infinity, own: false, filters: [] };
    group.own ||= tag?.group !== undefined;
    group.order = Math.min(group.order, order);
    group.filters.push({ key: `tag:${id}`, label: tag?.label ?? id, ids, order });
    tagGroups.set(name, group);
  }
  const named = [...tagGroups.entries()].sort(
    ([a, ga], [b, gb]) => Number(gb.own) - Number(ga.own) || ga.order - gb.order || a.localeCompare(b),
  );
  for (const [name, group] of named) {
    group.filters.sort((a, b) => a.order - b.order || byLabel(a, b));
    groups.push({ label: name, filters: group.filters.map(({ key, label, ids }) => ({ key, label, ids })) });
  }

  const regions = new Map<string, Set<string>>();
  const loose: Filter[] = [];
  for (const [placeId, ids] of placed) {
    const place = places[placeId]!;
    if (place.region) {
      const set = regions.get(place.region) ?? new Set<string>();
      for (const id of ids) set.add(id);
      regions.set(place.region, set);
    } else {
      loose.push({ key: `place:${placeId}`, label: place.name, ids });
    }
  }
  const regionOrder = manifest.family.regions ?? [];
  const rank = (r: string) => {
    const i = regionOrder.indexOf(r);
    return i < 0 ? Infinity : i;
  };
  const placeFilters: Filter[] = [...regions.entries()]
    .sort(([a], [b]) => rank(a) - rank(b) || a.localeCompare(b))
    .map(([region, ids]) => ({ key: `region:${region}`, label: region, ids }));
  placeFilters.push(...loose.sort(byLabel));
  if (placeFilters.length) groups.push({ label: 'Places', filters: placeFilters });

  const lines = [...lined.entries()]
    .filter(([, ids]) => ids.size > 1)
    .sort(([a, x], [b, y]) => y.size - x.size || a.localeCompare(b))
    .map(([line, ids]) => ({ key: `line:${line}`, label: line, ids }));
  if (lines.length) groups.push({ label: 'Family lines', filters: lines });

  const living = new Set(family.people.filter((p) => p.living).map((p) => p.id));
  if (living.size) groups.push({ label: 'Now', filters: [{ key: 'living', label: 'With us now', ids: living }] });

  return groups;
}

/** The filter with this key among the groups, or null when none has it. */
export function findFilter(groups: readonly FilterGroup[], key: string | null): Filter | null {
  if (!key) return null;
  for (const group of groups) for (const filter of group.filters) if (filter.key === key) return filter;
  return null;
}
