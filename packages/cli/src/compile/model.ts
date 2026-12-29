import {
  computeLight,
  internalLink,
  parseDate,
  showsAtLeast,
  type BundleData,
  type BundleCarer,
  type BundleConstellation,
  type BundleFamily,
  type BundleMedia,
  type BundleOldMap,
  type BundleParent,
  type BundlePerson,
  type BundlePlace,
  type BundlePlaceWords,
  type BundleTag,
  type SourceMedia,
  type SourcePlaceWords,
} from '@kinlight/schema';
import { publishStory, type LinkTarget, type Story } from './markdown.js';
import { roundAffine, scaleAffine } from './fit.js';
import { between, publishTies, type Levels } from './links.js';
import type { Picture, Rendition } from './media.js';
import type { CheckedMap } from './oldmaps.js';
import { wordsFor, type FamilySource, type PersonSource } from './read.js';
import { backdropOf, carerOf, parentId, parentOf, placeEntry } from './refs.js';
import type { Checked } from './validate.js';

/** Resolves a source path to its published picture, or null when it could not be published. */
export type PictureLookup = (written: string) => Promise<Picture | null>;

/** Each old map's scan as published, by its real path. */
export type ScanLookup = ReadonlyMap<string, Rendition>;

/** A place's old maps as published, with each fit made over to the scan's published size. */
function publishMaps(maps: readonly CheckedMap[] | undefined, scans: ScanLookup): BundleOldMap[] | undefined {
  const out = (maps ?? []).flatMap(({ map, file, w, h, fit }) => {
    const scan = scans.get(file);
    if (!scan) return [];
    return [{ src: scan.path, w: scan.w, h: scan.h, title: map.title.trim(), year: map.year, credit: map.credit.trim(), fit: roundAffine(scaleAffine(fit, scan.w / w, scan.h / h)) }];
  });
  return out.length ? out : undefined;
}

export function defaultAnchor(source: FamilySource): string | undefined {
  const memo = new Map<string, Set<string>>();
  const ancestors = (id: string, trail: Set<string>): Set<string> => {
    const known = memo.get(id);
    if (known) return known;
    const result = new Set<string>();
    if (trail.has(id)) return result;
    trail.add(id);
    const person = source.people.get(id);
    for (const slot of ['father', 'mother'] as const) {
      const parent = parentId(person?.data[slot]);
      if (parent === undefined || !source.people.has(parent)) continue;
      result.add(parent);
      for (const a of ancestors(parent, trail)) result.add(a);
    }
    trail.delete(id);
    memo.set(id, result);
    return result;
  };
  let best: string | undefined;
  let most = -1;
  for (const id of [...source.people.keys()].sort()) {
    const count = ancestors(id, new Set()).size;
    if (count > most) {
      best = id;
      most = count;
    }
  }
  return best;
}

function dateOf(value: string | number | undefined) {
  return value === undefined ? undefined : (parseDate(value) ?? undefined);
}

function publishParents(person: PersonSource, levels: Levels): BundleParent[] | undefined {
  const parents = (['father', 'mother'] as const).flatMap((slot): BundleParent[] => {
    const parent = parentOf(person.data[slot]);
    if (!parent) return [];
    const level = between(levels, person.id, parent.id);
    return [{ id: parent.id, slot, evidence: showsAtLeast(level, 'tree') ? parent.evidence : undefined, note: showsAtLeast(level, 'full') ? parent.note : undefined }];
  });
  return parents.length ? parents : undefined;
}

function publishCarers(person: PersonSource, levels: Levels): BundleCarer[] | undefined {
  if (!person.data.raised_by?.length) return undefined;
  return person.data.raised_by.map(carerOf).map((carer) => {
    const level = between(levels, person.id, carer.id);
    if (!showsAtLeast(level, 'tree')) return { id: carer.id };
    if (!showsAtLeast(level, 'full')) return { id: carer.id, kind: carer.kind };
    return { id: carer.id, kind: carer.kind, from: dateOf(carer.from), to: dateOf(carer.to), note: carer.note };
  });
}

/** The places a story links to, in order of first mention, then those listed that it does not link, in list order; without repeats, each with its note from the list. */
function placesOf(person: PersonSource, source: FamilySource): BundlePerson['places'] {
  const linked = person.story.links.map((link) => link.id).filter((id) => Object.hasOwn(source.places, id));
  const listed = new Map((person.data.places ?? []).map(placeEntry).map(({ id, note }) => [id, note]));
  const places = [...new Set([...linked, ...listed.keys()])];
  return places.length ? places.map((id) => ({ id, note: listed.get(id) })) : undefined;
}

/** Media entries as published, leaving out any whose file could not be; undefined for none listed. */
async function publishMedia(entries: readonly SourceMedia[] | undefined, picture: PictureLookup): Promise<BundleMedia[] | undefined> {
  if (!entries?.length) return undefined;
  const media: BundleMedia[] = [];
  for (const entry of entries) {
    const pic = entry.file === undefined ? null : await picture(entry.file);
    if (entry.file !== undefined && !pic) continue;
    media.push({
      kind: entry.kind,
      title: entry.title,
      caption: entry.caption,
      date: entry.date,
      credit: entry.credit,
      url: entry.url,
      src: pic?.full.path,
      thumb: pic?.thumb.path,
      w: pic?.full.w,
      h: pic?.full.h,
    });
  }
  return media;
}

async function publishPerson(
  person: PersonSource,
  source: FamilySource,
  levels: Levels,
  constellation: string | undefined,
  picture: PictureLookup,
  target: LinkTarget,
): Promise<BundlePerson> {
  const d = person.data;
  const level = levels.get(person.id)!;
  const full = showsAtLeast(level, 'full');

  const media = full ? await publishMedia(d.media, picture) : undefined;

  const story = full ? publishStory(person.story, target) : undefined;
  const places = full ? placesOf(person, source) : undefined;
  const tagline = showsAtLeast(level, 'tagline') ? d.tagline : undefined;
  const light = story
    ? (d.light ??
      computeLight({
        words: story.words,
        sources: d.sources?.length ?? 0,
        clippings: d.clippings?.length ?? 0,
        pictures: media?.filter((m) => m.src).length ?? 0,
        tagline: Boolean(tagline),
      }))
    : 0;

  return {
    id: person.id,
    name: d.name,
    short: d.short,
    brief: showsAtLeast(level, 'tree') ? d.brief : undefined,
    aka: showsAtLeast(level, 'tree') ? d.aka?.map((name) => ({ name })) : undefined,
    sex: d.sex,
    born: full ? dateOf(d.born) : undefined,
    died: full ? dateOf(d.died) : undefined,
    living: d.living ? true : undefined,
    placeholder: d.placeholder ? true : undefined,
    viewAs: d.view_as === false ? false : undefined,
    parents: publishParents(person, levels),
    raisedBy: publishCarers(person, levels),
    constellation,
    place: full ? d.place : undefined,
    places,
    line: d.line,
    tagline,
    tags: full ? d.tags : undefined,
    order: d.order,
    light,
    story: story?.paragraphs.length ? story.paragraphs : undefined,
    evidenceNote: full ? d.evidence_note : undefined,
    clippings: full ? d.clippings : undefined,
    media,
    wanted: full ? d.wanted : undefined,
    sources: full ? d.sources : undefined,
  };
}

export async function buildModel(
  source: FamilySource,
  { ties, seats, areas, streets, maps, levels, published }: Pick<Checked, 'ties' | 'seats' | 'areas' | 'streets' | 'maps' | 'levels' | 'published'>,
  picture: PictureLookup,
  scans: ScanLookup = new Map(),
): Promise<{ family: BundleFamily; data: BundleData }> {
  const ids = [...source.people.keys()].sort();
  const target: LinkTarget = (id) => {
    const person = source.people.get(id);
    if (person) return { href: internalLink('person', id), name: person.data.name };
    return { href: internalLink('place', id), name: source.places[id]!.name };
  };
  const people: BundlePerson[] = [];
  for (const id of ids) people.push(await publishPerson(source.people.get(id)!, source, levels, seats.get(id), picture, target));

  const bundleTies = publishTies(ties, levels);

  const wordsOf = async (id: string, words: SourcePlaceWords, constellation?: string): Promise<BundlePlaceWords> => {
    const told = source.placeStories.get(id)?.find((s) => s.constellation === constellation);
    const story = told ? publishStory(told.story, target).paragraphs : [];
    return { tagline: words.tagline, story: story.length ? story : undefined, media: await publishMedia(words.media, picture), sources: words.sources };
  };

  const places: Record<string, BundlePlace> = {};
  for (const id of [...published.places].sort()) {
    const place = source.places[id]!;
    const backdrop = place.backdrop === undefined ? undefined : backdropOf(place.backdrop);
    const shown = backdrop && (await picture(backdrop.file));
    const own: Record<string, BundlePlaceWords> = {};
    for (const c of source.constellations) {
      const words = wordsFor(place, c.id);
      if (words) own[c.id] = await wordsOf(id, words, c.id);
    }
    places[id] = {
      name: place.name,
      short: place.short,
      region: place.region,
      kind: place.kind,
      lat: place.lat,
      lon: place.lon,
      backdrop: shown ? { src: shown.full.path, w: shown.full.w, h: shown.full.h, credit: backdrop!.credit } : undefined,
      within: place.within,
      area: areas.get(id),
      streets: streets.get(id)?.path,
      maps: publishMaps(maps.get(id), scans),
      ...(await wordsOf(id, place)),
      constellations: Object.keys(own).length ? own : undefined,
    };
  }

  const tags: Record<string, BundleTag> = {};
  for (const id of [...published.tags].sort()) {
    const tag = Object.hasOwn(source.tags, id) ? source.tags[id]! : { label: id };
    tags[id] = { label: tag.label, group: tag.group, order: tag.order };
  }

  const shown = new Set(Object.values(places).map((place) => place.region));
  const regions = source.family.regions?.filter((region) => shown.has(region));

  const f = source.family;
  const several = source.constellations.length > 0;
  const describe = (story: Story) => {
    const { paragraphs } = publishStory(story, target);
    return paragraphs.length ? paragraphs : undefined;
  };
  const constellations: BundleConstellation[] = source.constellations.map((c) => ({
    id: c.id,
    title: c.title,
    subtitle: c.subtitle,
    description: describe(c.description),
    anchor: c.anchor,
    home: c.home,
    start: c.start,
  }));
  const family: BundleFamily = {
    title: f.title,
    subtitle: f.subtitle,
    description: describe(source.description),
    anchor: several ? undefined : (f.anchor ?? defaultAnchor(source)),
    home: f.home,
    start: f.start,
    regions: regions?.length ? regions : undefined,
    links: f.links,
    dateStyle: f.date_style,
    constellations: several ? constellations : undefined,
  };

  return { family, data: { people, ties: bundleTies, places, tags } };
}
