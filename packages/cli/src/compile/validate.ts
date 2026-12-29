import {
  assignConstellations,
  compareDates,
  dateSpan,
  formatDate,
  lifeStatus,
  parseDate,
  publishLevel,
  type FuzzyDate,
  type MembershipConstellation,
  type MembershipPerson,
  type PublishLevel,
  type SourceLiving,
  type BundleAreaPiece,
  type TieEnd,
  type TieKind,
} from '@kinlight/schema';
import { readArea } from './area.js';
import { publishTie, type Levels } from './links.js';
import { readAllMaps, type CheckedMap } from './oldmaps.js';
import { readStreets, type StreetsFile } from './streets.js';
import { countPeople, Diagnostics } from './diagnostics.js';
import { pictureProblem } from './media.js';
import { orderTies } from './tie-order.js';
import type { Story } from './markdown.js';
import { reachable, type Published } from './reach.js';
import { FAMILY_FILE, PLACES_FILE, TAGS_FILE, resolveSourceFile, wordsFor, type FamilySource, type PersonSource } from './read.js';
import { backdropOf, carerOf, parentId, partnerOf, placeEntry } from './refs.js';

export interface Tie {
  a: string;
  b: string;
  kind?: TieKind;
  ended?: TieEnd;
  from?: FuzzyDate;
  to?: FuzzyDate;
  note?: string;
  /** Each person whose file writes it, and its index in their `partners`. */
  listed: { person: string; index: number }[];
}

export interface Checked {
  ties: Tie[];
  /** Source path as written → real path on disk, for every file that resolved. */
  files: Map<string, string>;
  /** Place id → its land, for every place with an `area`. */
  areas: Map<string, BundleAreaPiece[]>;
  /** Place id → its streets as published, for every place with `streets`. */
  streets: Map<string, StreetsFile>;
  /** Place id → its old maps that could be fitted, for every place with `maps`. */
  maps: Map<string, CheckedMap[]>;
  /** Person id → constellation id, for everyone; empty when the sky has no constellations. */
  seats: Map<string, string>;
  /** Person id → how much of them is published, for everyone. */
  levels: Levels;
  published: Published;
}

type PersonData = Pick<PersonSource, 'id' | 'file' | 'data' | 'yaml'>;

/** The people alone, which is all that the ties between them are read from. */
interface PeopleSource {
  people: ReadonlyMap<string, PersonData>;
}

const UNREACHABLE_NAMED = 10;

const dateOf = (value: string | number | undefined): FuzzyDate | undefined =>
  value === undefined ? undefined : (parseDate(value) ?? undefined);

export async function validateFamily(source: FamilySource, diagnostics: Diagnostics, now: Date): Promise<Checked> {
  const { people, places, tags, family, familyYaml } = source;
  const personLine = (person: PersonSource, ...path: (string | number)[]) => person.yaml.lineOf(path);

  const unknownPerson = (id: string) => {
    const close = [...people.keys()].filter((other) => other.split('-').some((w) => id.split('-').includes(w) && w.length > 2));
    const hint = close.length ? ` Did you mean ${close.slice(0, 3).map((c) => `\`${c}\``).join(' or ')}?` : '';
    return `there is no \`people/${id}.md\`.${hint}`;
  };

  const declared = new Set(source.constellations.map((c) => c.id));
  const unknownConstellation = (id: string) =>
    declared.size === 0
      ? `constellation \`${id}\`: ${FAMILY_FILE} declares no \`constellations\`, so there is only one tree. Remove this line, or add the constellations to ${FAMILY_FILE}.`
      : `constellation \`${id}\` is not declared in ${FAMILY_FILE}, which has ${[...declared].map((c) => `\`${c}\``).join(', ')}. Use one of those, or correct the id.`;

  for (const id of Object.keys(places).sort()) {
    if (!people.has(id)) continue;
    diagnostics.error(
      PLACES_FILE,
      source.placesYaml?.lineOf([id]),
      `\`${id}\` is both a place here and a person, \`people/${id}.md\`. An id names one thing: rename the place or the person's file, and correct everything that refers to it.`,
    );
  }

  for (const person of people.values()) {
    const { data } = person;
    const father = parentId(data.father);
    if (father !== undefined && father !== person.id && father === parentId(data.mother)) {
      diagnostics.error(person.file, personLine(person, 'mother'), `${father} is named as both the father and the mother. Keep the one that is right.`);
    }
    for (const slot of ['father', 'mother'] as const) {
      const id = parentId(data[slot]);
      if (id === undefined) continue;
      if (id === person.id) diagnostics.error(person.file, personLine(person, slot), `${person.id} is named as their own ${slot}.`);
      else if (!people.has(id)) diagnostics.error(person.file, personLine(person, slot), `${slot} \`${id}\`: ${unknownPerson(id)}`);
    }
    data.partners?.forEach((ref, i) => {
      const { id, from, to } = partnerOf(ref);
      checkOrder(person, ['partners', i, 'to'], dateOf(from), dateOf(to), diagnostics);
      if (id === person.id) diagnostics.error(person.file, personLine(person, 'partners', i), `${person.id} is listed as their own partner.`);
      else if (!people.has(id)) diagnostics.error(person.file, personLine(person, 'partners', i), `partner \`${id}\`: ${unknownPerson(id)}`);
    });
    checkCarers(person, source, diagnostics, unknownPerson);
    if (data.constellation !== undefined && !declared.has(data.constellation)) {
      diagnostics.error(person.file, personLine(person, 'constellation'), unknownConstellation(data.constellation));
    }
    if (data.place !== undefined && !Object.hasOwn(places, data.place)) {
      diagnostics.error(person.file, personLine(person, 'place'), `place \`${data.place}\` is not in ${PLACES_FILE}. Add it there, or correct the id.`);
    }
    checkPlaceList(person, source, diagnostics);
    data.tags?.forEach((tag, i) => {
      if (!Object.hasOwn(tags, tag)) {
        diagnostics.warn(person.file, personLine(person, 'tags', i), `tag \`${tag}\` has no entry in ${TAGS_FILE}, so it will be labelled "${tag}". Add \`${tag}: { label: … }\` there.`);
      }
    });
  }

  if (family.anchor !== undefined && !people.has(family.anchor)) {
    diagnostics.error(FAMILY_FILE, familyYaml.lineOf(['anchor']), `anchor \`${family.anchor}\`: ${unknownPerson(family.anchor)}`);
  }
  if (family.home !== undefined && !Object.hasOwn(places, family.home)) {
    diagnostics.error(FAMILY_FILE, familyYaml.lineOf(['home']), `home \`${family.home}\` is not in ${PLACES_FILE}. Add it there, or correct the id.`);
  }
  family.start?.forEach((id, i) => {
    if (!people.has(id)) diagnostics.error(FAMILY_FILE, familyYaml.lineOf(['start', i]), `start \`${id}\`: ${unknownPerson(id)}`);
  });
  checkRepeats(source, diagnostics);

  checkConstellationIds(source, diagnostics, unknownPerson);
  checkPosition(source, diagnostics);
  checkPlaceConstellations(source, diagnostics);
  checkWithin(source, diagnostics);
  checkLinks(source, diagnostics);
  const levels = levelsOf(source, diagnostics, now);
  const published = reachable(source, levels);
  livingInPlaceStories(source, levels, published, diagnostics);
  yearsInIds(source, levels, diagnostics);

  const ties = orderTies(mergeTies(source, diagnostics), source, levels, diagnostics);
  tiesToADeath(source, ties, diagnostics);
  engagementsLeftOpen(source, ties, diagnostics);
  findCycles(source, diagnostics);
  findMutualCare(source, diagnostics);
  const seats = seatPeople(source, ties, levels, diagnostics);
  const files = await checkFiles(source, diagnostics);
  const areas = await readAreas(source, diagnostics);
  const streets = await readAllStreets(source, diagnostics);
  const maps = await readAllMaps(source, diagnostics);
  checkDates(source, ties, diagnostics, now);
  return { ties, files, areas, streets, maps, seats, levels, published };
}

/** Reports a story offered twice in one `start`, and warns of two family links to one address. */
function checkRepeats({ family, familyYaml, constellations }: FamilySource, diagnostics: Diagnostics): void {
  const starts = (ids: readonly string[] | undefined, ...path: (string | number)[]) =>
    ids?.forEach((id, i) => {
      if (ids.indexOf(id) < i) diagnostics.error(FAMILY_FILE, familyYaml.lineOf([...path, 'start', i]), `${id} is listed twice in \`start\`. Keep one entry.`);
    });
  starts(family.start);
  constellations.forEach((c, index) => starts(c.start, 'constellations', index));
  const addresses = family.links?.map(({ url }) => new URL(url).href);
  addresses?.forEach((address, i) => {
    const first = addresses.indexOf(address);
    if (first < i) {
      const { label } = family.links![first]!;
      diagnostics.warn(FAMILY_FILE, familyYaml.lineOf(['links', i]), `the link "${family.links![i]!.label}" goes to the same address as "${label}". Correct its \`url\`, or keep one of the two.`);
    }
  });
}

function checkLinks(source: FamilySource, diagnostics: Diagnostics): void {
  const check = (story: Story, file: string) => {
    for (const { id, line } of story.links) {
      if (source.people.has(id) || Object.hasOwn(source.places, id)) continue;
      diagnostics.error(file, line, `\`[[${id}]]\` links to nothing: there is no \`people/${id}.md\` and no place \`${id}\` in ${PLACES_FILE}. Correct the id, or add the person or place.`);
    }
  };
  check(source.description, FAMILY_FILE);
  for (const c of source.constellations) check(c.description, FAMILY_FILE);
  for (const person of source.people.values()) check(person.story, person.file);
  for (const [id, stories] of source.placeStories) {
    for (const { file, story } of stories) {
      check(story, file);
      for (const link of story.links) {
        if (link.id === id) diagnostics.error(file, link.line, `\`[[${id}]]\` is a link from the story of ${id} to itself. Write the place's name as plain text.`);
      }
    }
  }
}

/** How much of everyone is published. Warns once, naming all those treated as living only because nothing says whether they are. */
function levelsOf(source: FamilySource, diagnostics: Diagnostics, now: Date): Map<string, PublishLevel> {
  const { people, family, familyYaml } = source;
  const { living } = family;
  const levels = new Map([...people].map(([id, { data }]) => [id, publishLevel(data, living, now)]));
  const unmarked = [...people.values()]
    .filter(({ id, data }) => data.publish === undefined && levels.get(id) !== 'full' && lifeStatus(data, living.presumed_dead_after, now) === 'unmarked')
    .map((person) => person.id)
    .sort();
  if (unmarked.length > 0) {
    const who = unmarked.length === 1 ? 'person is held back as if living, because nothing in their file says' : 'people are held back as if living, because nothing in their files says';
    diagnostics.warn(
      FAMILY_FILE,
      familyYaml.lineOf(['living']),
      `${unmarked.length} ${who} whether they are: ${unmarked.join(', ')}. For anyone who has died, write \`living: false\` in their file, or a \`died\` date as near as you know it, even \`died: before 1950\`. For anyone alive, write \`living: true\`.`,
    );
  }
  return levels;
}

/**
 * Warns where a published place's story, which the living settings do not reach, links to or
 * names in full someone who is not published in full.
 */
function livingInPlaceStories(source: FamilySource, levels: Levels, published: Published, diagnostics: Diagnostics): void {
  const withheld = [...source.people.values()].filter((p) => levels.get(p.id) !== 'full').sort((a, b) => (a.id < b.id ? -1 : 1));
  if (withheld.length === 0) return;
  for (const [id, stories] of source.placeStories) {
    if (!published.places.has(id)) continue;
    for (const { file, story } of stories) {
      const linked = new Map(story.links.map((link) => [link.id, link.line]));
      const text = story.paragraphs.map((runs) => runs.map((run) => (run.ref === undefined ? run.text : '\0')).join('')).join('\0');
      for (const person of withheld) {
        const named = linked.has(person.id) || containsName(text, person.data.name);
        if (!named) continue;
        diagnostics.warn(
          file,
          linked.get(person.id),
          `the story of ${id} names ${person.data.name}, who is ${person.data.living ? 'living and ' : ''}not published in full. A place's story is published just as it is written, so everything it says about them is shared. Leave them out of it, or write \`publish: full\` in their file if they have agreed.`,
        );
      }
    }
  }
}

/** Whether `name` stands in `text` as whole words, spaces between them as written or any other run of spaces. */
function containsName(text: string, name: string): boolean {
  const words = name.normalize('NFC').trim().split(/\s+/).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  return new RegExp(`(?<![\\p{L}\\p{N}])${words.join('\\s+')}(?![\\p{L}\\p{N}])`, 'u').test(text.normalize('NFC'));
}

/** Whether an id gives a year, with or without the zero before one of three digits. A smaller number counts only as four digits, since `-2` tells two people of one name apart. */
function holdsYear(id: string, year: number): boolean {
  if (id.includes(String(year).padStart(4, '0'))) return true;
  return year >= 100 && year < 1000 && new RegExp(`(?<!\\d)${year}(?!\\d)`).test(id);
}

/** Warns where the id of someone not published in full holds the year of their own birth or death, since an id is always published. */
function yearsInIds(source: FamilySource, levels: Levels, diagnostics: Diagnostics): void {
  for (const { id, file, data, yaml } of source.people.values()) {
    if (levels.get(id) === 'full') continue;
    for (const key of ['born', 'died'] as const) {
      const date = dateOf(data[key]);
      const year = [date?.year, date?.to?.year].find((y) => y !== undefined && holdsYear(id, y));
      if (year === undefined) continue;
      diagnostics.warn(
        file,
        yaml.lineOf([key]),
        `the id \`${id}\` gives the year ${year}, from a \`${key}\` date that is not published, and ids are published: anyone who chooses this person sees it in the address. Rename the file without the year, adding a number such as \`-2\` if two people share a name, and write the new id wherever another file names this one. Links already sent to the old address will no longer open at this person.`,
      );
    }
  }
}

/** Reports a `to`, written at `path`, that is certainly earlier than its `from`, which is in `fromFile` when that is another file. */
function checkOrder(person: PersonData, path: (string | number)[], from: FuzzyDate | undefined, to: FuzzyDate | undefined, diagnostics: Diagnostics, fromFile?: string): void {
  if (from && to && endsBeforeItBegins(from, to)) {
    diagnostics.error(person.file, person.yaml.lineOf(path), `\`to\` ${formatDate(to)} is earlier than \`from\` ${formatDate(from)}${fromFile === undefined ? '' : ` in ${fromFile}`}. One of them is wrong, or the two are swapped.`);
  }
}

function checkPosition(source: FamilySource, diagnostics: Diagnostics): void {
  for (const [id, { lat, lon }] of Object.entries(source.places)) {
    if ((lat === undefined) === (lon === undefined)) continue;
    const [has, lacks] = lat === undefined ? ['lon', 'lat'] : ['lat', 'lon'];
    diagnostics.error(PLACES_FILE, source.placesYaml?.lineOf([id, has!]), `\`${id}\` has \`${has}\` but no \`${lacks}\`. A spot on the map needs both: add \`${lacks}\`, or remove \`${has}\`.`);
  }
}

/** Checks the ids under each place's `constellations`, or warns that they do nothing in a sky with one tree. */
function checkPlaceConstellations(source: FamilySource, diagnostics: Diagnostics): void {
  const declared = source.constellations.map((c) => c.id);
  for (const [id, place] of Object.entries(source.places)) {
    if (!place.constellations) continue;
    if (declared.length === 0) {
      diagnostics.warn(
        PLACES_FILE,
        source.placesYaml?.lineOf([id, 'constellations']),
        `\`${id}\` has \`constellations\`, but ${FAMILY_FILE} declares none, so what is under it is not shown. Move it to the place itself, or add the constellations to ${FAMILY_FILE}.`,
      );
      continue;
    }
    for (const constellation of Object.keys(place.constellations)) {
      if (declared.includes(constellation)) continue;
      diagnostics.error(
        PLACES_FILE,
        source.placesYaml?.lineOf([id, 'constellations', constellation]),
        `\`${constellation}\`, under the \`constellations\` of \`${id}\`, is not declared in ${FAMILY_FILE}, which has ${declared.map((c) => `\`${c}\``).join(', ')}. Use one of those, or correct the id.`,
      );
    }
  }
}

function checkWithin(source: FamilySource, diagnostics: Diagnostics): void {
  const { places, placesYaml } = source;
  const ids = Object.keys(places).sort();
  for (const id of ids) {
    const within = places[id]!.within;
    const line = placesYaml?.lineOf([id, 'within']);
    if (within === id) diagnostics.error(PLACES_FILE, line, `\`${id}\` is named as within itself. Remove \`within\`, or name the place it sits inside.`);
    else if (within !== undefined && !Object.hasOwn(places, within)) diagnostics.error(PLACES_FILE, line, `within \`${within}\` is not in ${PLACES_FILE}. Add it there, or correct the id.`);
  }

  const done = new Set<string>();
  for (const start of ids) {
    const trail: string[] = [];
    let id: string | undefined = start;
    while (id !== undefined && Object.hasOwn(places, id) && !done.has(id) && !trail.includes(id)) {
      trail.push(id);
      id = places[id]!.within;
    }
    for (const seen of trail) done.add(seen);
    if (id === undefined || !trail.includes(id)) continue;
    const loop = trail.slice(trail.indexOf(id));
    if (loop.length < 2) continue;
    const first = [...loop].sort()[0]!;
    const at = loop.indexOf(first);
    const ordered = [...loop.slice(at), ...loop.slice(0, at), first];
    diagnostics.error(
      PLACES_FILE,
      placesYaml?.lineOf([first, 'within']),
      `\`${first}\` is within itself: ${ordered.join(' → ')}, each inside the next. One of these \`within\` entries is wrong.`,
    );
  }
}

function checkCarers(person: PersonSource, source: FamilySource, diagnostics: Diagnostics, unknownPerson: (id: string) => string): void {
  const seen = new Set<string>();
  person.data.raised_by?.forEach((ref, i) => {
    const { id, from, to } = carerOf(ref);
    const line = person.yaml.lineOf(['raised_by', i]);
    checkOrder(person, ['raised_by', i, 'to'], dateOf(from), dateOf(to), diagnostics);
    if (id === person.id) {
      diagnostics.error(person.file, line, `${person.id} is listed in \`raised_by\` as raising themselves. Remove the entry.`);
      return;
    }
    if (!source.people.has(id)) {
      diagnostics.error(person.file, line, `raised_by \`${id}\`: ${unknownPerson(id)}`);
      return;
    }
    if (seen.has(id)) {
      diagnostics.error(person.file, line, `${id} is listed twice in \`raised_by\`. Keep one entry; if the care had two spells, give it the years from the start of the first to the end of the last and say so in its \`note\`.`);
      return;
    }
    seen.add(id);
    for (const slot of ['father', 'mother'] as const) {
      if (parentId(person.data[slot]) !== id) continue;
      diagnostics.warn(person.file, line, `${id} is this person's ${slot} and is also listed in \`raised_by\`. A ${slot} needs no \`raised_by\` entry; remove it.`);
    }
  });
}

function checkPlaceList(person: PersonSource, source: FamilySource, diagnostics: Diagnostics): void {
  const seen = new Set<string>();
  person.data.places?.forEach((ref, i) => {
    const { id: place } = placeEntry(ref);
    const line = person.yaml.lineOf(['places', i]);
    if (!Object.hasOwn(source.places, place)) {
      diagnostics.error(person.file, line, `the place \`${place}\` in \`places\` is not in ${PLACES_FILE}. Add it there, or correct the id.`);
    } else if (seen.has(place)) {
      diagnostics.error(person.file, line, `${place} is listed twice in \`places\`. Keep one entry, with everything its note needs to say.`);
    }
    seen.add(place);
  });
}

function findMutualCare(source: FamilySource, diagnostics: Diagnostics): void {
  const carers = (person: PersonSource) => (person.data.raised_by ?? []).map((ref) => carerOf(ref).id);
  for (const id of [...source.people.keys()].sort()) {
    const person = source.people.get(id)!;
    carers(person).forEach((carer, i) => {
      const other = source.people.get(carer);
      if (carer <= id || !other || !carers(other).includes(id)) return;
      diagnostics.error(
        person.file,
        person.yaml.lineOf(['raised_by', i]),
        `${id} and ${carer} are each listed in \`raised_by\` as raising the other. Keep the entry on the one who was raised, and remove the one in ${other.file}.`,
      );
    });
  }
}

function checkConstellationIds(source: FamilySource, diagnostics: Diagnostics, unknownPerson: (id: string) => string): void {
  const { familyYaml, people, places } = source;
  const anchoredBy = new Map<string, string>();
  source.constellations.forEach((c, index) => {
    const at = (...path: (string | number)[]) => familyYaml.lineOf(['constellations', index, ...path]);
    if (!people.has(c.anchor)) {
      diagnostics.error(FAMILY_FILE, at('anchor'), `the anchor of constellation \`${c.id}\`, \`${c.anchor}\`: ${unknownPerson(c.anchor)}`);
    } else if (anchoredBy.has(c.anchor)) {
      diagnostics.error(
        FAMILY_FILE,
        at('anchor'),
        `constellations \`${anchoredBy.get(c.anchor)}\` and \`${c.id}\` both have ${c.anchor} as their anchor. Each constellation needs an anchor of its own; choose someone else for one of them.`,
      );
    } else {
      anchoredBy.set(c.anchor, c.id);
    }
    if (c.home !== undefined && !Object.hasOwn(places, c.home)) {
      diagnostics.error(FAMILY_FILE, at('home'), `the home of constellation \`${c.id}\`, \`${c.home}\`, is not in ${PLACES_FILE}. Add it there, or correct the id.`);
    }
    c.start?.forEach((id, i) => {
      if (!people.has(id)) diagnostics.error(FAMILY_FILE, at('start', i), `start \`${id}\` in constellation \`${c.id}\`: ${unknownPerson(id)}`);
    });
  });
}

/** Everyone one step away from each person: parents, children, partners, co-parents, carers and those cared for. */
function neighbours(source: PeopleSource, ties: Tie[]): Map<string, Set<string>> {
  const links = new Map([...source.people.keys()].map((id) => [id, new Set<string>()]));
  const join = (a: string | undefined, b: string | undefined) => {
    if (a === undefined || b === undefined || a === b || !links.has(a) || !links.has(b)) return;
    links.get(a)!.add(b);
    links.get(b)!.add(a);
  };
  for (const tie of ties) join(tie.a, tie.b);
  for (const person of source.people.values()) {
    const father = parentId(person.data.father);
    const mother = parentId(person.data.mother);
    join(person.id, father);
    join(person.id, mother);
    join(father, mother);
    for (const ref of person.data.raised_by ?? []) join(person.id, carerOf(ref).id);
  }
  return links;
}

/** Everyone some constellation's anchor can reach along `links`. */
function reachedFrom(anchors: readonly string[], links: ReadonlyMap<string, ReadonlySet<string>>): Set<string> {
  const reached = new Set(anchors.filter((id) => links.has(id)));
  for (const id of reached) for (const next of links.get(id)!) reached.add(next);
  return reached;
}

/** Everyone with the links that seat them: those that are published, so that a seat gives away no tie that is withheld. */
function members(source: PeopleSource, links: ReadonlyMap<string, ReadonlySet<string>>): MembershipPerson[] {
  return [...source.people.keys()].sort().map((id) => ({
    id,
    constellation: source.people.get(id)!.data.constellation,
    neighbours: [...links.get(id)!].sort(),
  }));
}

const publishedLinks = (source: PeopleSource, ties: Tie[], levels: Levels) => neighbours(source, ties.filter((tie) => publishTie(tie, levels)));

/** Person id → constellation id, as a build seats the people of a family that has no mistakes. */
export function seatsOf(people: PeopleSource['people'], constellations: readonly MembershipConstellation[], living: SourceLiving, now: Date): Map<string, string> {
  const source = { people };
  const levels = new Map([...people].map(([id, { data }]) => [id, publishLevel(data, living, now)]));
  return assignConstellations(members(source, publishedLinks(source, mergeTies(source, new Diagnostics()), levels)), constellations);
}

function seatPeople(source: FamilySource, ties: Tie[], levels: Levels, diagnostics: Diagnostics): Map<string, string> {
  const { constellations, familyYaml } = source;
  if (constellations.length === 0) return new Map();
  const links = publishedLinks(source, ties, levels);
  const people = members(source, links);
  const seats = assignConstellations(people, constellations);

  const title = new Map(constellations.map((c) => [c.id, c.title]));
  constellations.forEach((c, index) => {
    c.start?.forEach((id, i) => {
      const seat = seats.get(id);
      if (seat === undefined || seat === c.id || !title.has(seat)) return;
      const other = constellations.find((o) => o !== c && o.start?.includes(id));
      diagnostics.error(
        FAMILY_FILE,
        familyYaml.lineOf(['constellations', index, 'start', i]),
        other
          ? `\`${id}\` is in the \`start\` of both \`${other.id}\` and \`${c.id}\`, and everyone belongs to one constellation. Take them out of one of the two.`
          : `start \`${id}\` is in constellation \`${seat}\` (${title.get(seat)}), not \`${c.id}\`. Take them out of this \`start\`, which says nothing about them, or move them to the one of \`${seat}\`. To show them in \`${c.id}\` instead, write \`constellation: ${c.id}\` in their file. That is published: it seats them there for every visitor, and can give away a tie that is left out.`,
      );
    });
  });

  const anchors = constellations.map((c) => c.anchor);
  const reached = reachedFrom(anchors, links);
  const reachedByAll = reachedFrom(anchors, neighbours(source, ties));
  const left = people.filter((p) => p.constellation === undefined && !reached.has(p.id)).map((p) => p.id);
  const warnOf = (ids: string[], why: string, advice: string) => {
    if (ids.length === 0) return;
    const named = ids.slice(0, UNREACHABLE_NAMED).join(', ');
    const more = ids.length > UNREACHABLE_NAMED ? ` and ${ids.length - UNREACHABLE_NAMED} more` : '';
    const first = constellations[0]!;
    diagnostics.warn(
      FAMILY_FILE,
      familyYaml.lineOf(['constellations']),
      `${countPeople(ids.length)} ${why}, so ${ids.length === 1 ? 'they are' : 'they are all'} shown in \`${first.id}\` (${first.title}): ${named}${more}. ${advice}`,
    );
  };
  warnOf(
    left.filter((id) => !reachedByAll.has(id)),
    "cannot be reached from any constellation's anchor",
    'Link them to someone in the tree, or write `constellation:` in their files.',
  );
  const cutOff = left.filter((id) => reachedByAll.has(id));
  warnOf(
    cutOff,
    `${cutOff.length === 1 ? 'is' : 'are'} joined to the constellations only through a tie that is over and is not published`,
    'Seating them by that tie would give it away. To seat them elsewhere, write `constellation:` in their files, which is published.',
  );
  return seats;
}

/** One `partners` entry, with where it is written. */
interface Listed {
  tie: Omit<Tie, 'a' | 'b' | 'listed'>;
  person: PersonData;
  index: number;
}

const spelled = (date: FuzzyDate | undefined) => date && formatDate(date);

function describeTie({ kind, ended, from, to }: Listed['tie']): string {
  return [kind ?? 'no kind', from && `from ${formatDate(from)}`, to && `to ${formatDate(to)}`, ended && `ended ${ended}`].filter(Boolean).join(', ');
}

/** Whether two entries could be the same tie: nothing said in both is said differently. */
function agree(x: Listed['tie'], y: Listed['tie']): boolean {
  const fits = (p: string | undefined, q: string | undefined) => p === undefined || q === undefined || p === q;
  return fits(x.kind, y.kind) && fits(x.ended, y.ended) && fits(spelled(x.from), spelled(y.from)) && fits(spelled(x.to), spelled(y.to));
}

const endsBeforeItBegins = (from: FuzzyDate | undefined, to: FuzzyDate | undefined): boolean => !!from && !!to && compareDates(to, from) === -1;

/** Those of `candidates` that `tie` could be: all that agree with it, but for any it would end before it began, and only those that end when it does if some do. */
function couldBe(tie: Listed['tie'], candidates: readonly Listed[]): Listed[] {
  const agreeing = candidates.filter((other) => agree(other.tie, tie));
  const possible = agreeing.filter((other) => !endsBeforeItBegins(other.tie.from ?? tie.from, other.tie.to ?? tie.to));
  // With none possible, the first is the one whose dates are reported as out of order.
  if (possible.length === 0) return agreeing.slice(0, 1);
  const ending = tie.to ? possible.filter((other) => spelled(other.tie.to) === spelled(tie.to)) : [];
  return ending.length > 0 ? ending : possible;
}

/** Orders one person's entries for the same partner, each with a `from` of its own, by the first day they could have begun. Two that could have begun on the same first day keep the order of the file. */
function byStart({ tie: x }: Listed, { tie: y }: Listed): number {
  const [a, b] = [dateSpan(x.from!).first, dateSpan(y.from!).first];
  return a < b ? -1 : a > b ? 1 : 0;
}

/** Every tie, once each, by couple and then by when it began. A tie both people write is matched up, each side adding what the other leaves out. */
function mergeTies(source: PeopleSource, diagnostics: Diagnostics): Tie[] {
  const couples = new Map<string, [Listed[], Listed[]]>();
  for (const id of [...source.people.keys()].sort()) {
    const person = source.people.get(id)!;
    person.data.partners?.forEach((ref, index) => {
      const { id: other, from, to, ...said } = partnerOf(ref);
      if (other === id || !source.people.has(other)) return;
      const key = [id, other].sort().join(' ');
      const sides = couples.get(key) ?? couples.set(key, [[], []]).get(key)!;
      const tie: Listed['tie'] = { ...said };
      if (from !== undefined) tie.from = dateOf(from)!;
      if (to !== undefined) tie.to = dateOf(to)!;
      sides[id < other ? 0 : 1].push({ tie, person, index });
    });
  }

  const ties: Tie[] = [];
  for (const key of [...couples.keys()].sort()) {
    const [a, b] = key.split(' ') as [string, string];
    const sides = couples.get(key)!;
    let clear = true;
    for (const [side, other] of [
      [sides[0], b],
      [sides[1], a],
    ] as const) {
      if (side.length < 2 || new Set(side.map(({ tie }) => spelled(tie.from) ?? '')).size === side.length && side.every(({ tie }) => tie.from)) continue;
      clear = false;
      const { person, index } = side[1]!;
      diagnostics.error(person.file, person.yaml.lineOf(['partners', index]), `${other} is listed ${side.length} times in \`partners\`. If they were together more than once, give each entry its own \`from\`; if not, keep one entry.`);
    }
    if (!clear) continue;
    for (const side of sides) side.sort(byStart);
    const [longer, shorter] = sides[0].length >= sides[1].length ? sides : [sides[1], sides[0]];
    const merged = new Map(longer.map((entry) => [entry, { ...entry.tie, listed: [{ person: entry.person.id, index: entry.index }] }]));
    const free = new Set(longer);
    for (const { tie, person, index } of shorter) {
      const same = couldBe(tie, [...free]);
      if (same.length > 1) {
        const facing = longer[0]!.person;
        diagnostics.error(
          person.file,
          person.yaml.lineOf(['partners', index]),
          `the tie with ${facing.id} could be ${same.length === 2 ? 'either' : 'any'} of ${same.length} in ${facing.file}: ${same.map((other) => `"${describeTie(other.tie)}"`).join(' or ')}. Give it the \`from\` of the one meant.`,
        );
        continue;
      }
      const match = same[0];
      if (match === undefined) {
        const facing = longer.find((other) => tie.from && spelled(other.tie.from) === spelled(tie.from)) ?? [...free][0]!;
        const [late, early] = facing.person.id < person.id ? [{ tie, person, index }, facing] : [facing, { tie, person, index }];
        diagnostics.error(
          late.person.file,
          late.person.yaml.lineOf(['partners', late.index]),
          `the tie with ${early.person.id} says "${describeTie(late.tie)}", but in ${early.person.file} it says "${describeTie(early.tie)}". Make the two entries agree, or keep only one.`,
        );
        continue;
      }
      free.delete(match);
      const entries = [match, { tie, person, index }];
      const [starts, ends] = [entries.find((entry) => entry.tie.from && !entry.tie.to), entries.find((entry) => entry.tie.to && !entry.tie.from)];
      if (starts && ends) checkOrder(ends.person, ['partners', ends.index, 'to'], starts.tie.from, ends.tie.to, diagnostics, starts.person.file);
      const notes = [...new Set([match.tie.note, tie.note].filter((note) => note !== undefined))];
      merged.set(match, { ...tie, ...match.tie, listed: [...merged.get(match)!.listed, { person: person.id, index }], ...(notes.length > 0 && { note: notes.join(' ') }) });
    }
    for (const tie of merged.values()) ties.push({ a, b, ...tie });
  }
  return ties;
}

/** The one year a date is in, or undefined when it could be in others. */
const soleYear = (date: FuzzyDate | undefined) => (date && !date.to && date.qualifier !== 'before' && date.qualifier !== 'after' ? date.year : undefined);

/** Warns of a tie that ends in the year one of the two died and does not say how, which is shown as one that ended before the death. */
function tiesToADeath(source: FamilySource, ties: readonly Tie[], diagnostics: Diagnostics): void {
  for (const { a, b, to, ended, listed } of ties) {
    const year = soleYear(to);
    if (ended !== undefined || year === undefined) continue;
    const died = [a, b].find((id) => soleYear(dateOf(source.people.get(id)!.data.died)) === year);
    if (died === undefined) continue;
    const { person, index } = listed.find((entry) => partnerOf(source.people.get(entry.person)!.data.partners![entry.index]!).to !== undefined)!;
    const { file, yaml } = source.people.get(person)!;
    diagnostics.warn(
      file,
      yaml.lineOf(['partners', index, 'to']),
      `the tie with ${person === a ? b : a} has a \`to\` in ${year}, the year ${died} died, and does not say how it ended, so it is shown as one that was over before the death. If it lasted until then, add \`ended: death\`.`,
    );
  }
}

/** Warns of an engagement with no end between two who also married and parted: it is the one tie between them not over, so they are shown as engaged. */
function engagementsLeftOpen(source: FamilySource, ties: readonly Tie[], diagnostics: Diagnostics): void {
  const parted = ({ ended, to }: Tie) => (ended !== undefined ? ended !== 'death' : to !== undefined);
  for (const open of ties) {
    if (open.kind !== 'engaged' || open.to !== undefined || open.ended !== undefined) continue;
    const between = ties.filter((tie) => tie.a === open.a && tie.b === open.b && tie.kind === 'married');
    const cameAfter = (tie: Tie) => !!open.from && !!(tie.to ?? tie.from) && compareDates(open.from, (tie.to ?? tie.from)!) === 1;
    if (between.some((tie) => !parted(tie)) || !between.some((tie) => parted(tie) && !cameAfter(tie))) continue;
    const { person, index } = open.listed[0]!;
    const { file, yaml } = source.people.get(person)!;
    diagnostics.warn(
      file,
      yaml.lineOf(['partners', index]),
      `the engagement to ${person === open.a ? open.b : open.a} has no \`to\` and does not say how it ended, and the two also married and parted, so they are shown as engaged still. If it ended when they married, give it a \`to\`.`,
    );
  }
}

function findCycles(source: FamilySource, diagnostics: Diagnostics): void {
  const state = new Map<string, 'visiting' | 'done'>();
  const stack: string[] = [];
  const reported = new Set<string>();
  const visit = (id: string) => {
    state.set(id, 'visiting');
    stack.push(id);
    const person = source.people.get(id)!;
    for (const slot of ['father', 'mother'] as const) {
      const parent = parentId(person.data[slot]);
      if (parent === undefined || parent === id || !source.people.has(parent)) continue;
      if (state.get(parent) === 'visiting') {
        const cycle = stack.slice(stack.indexOf(parent));
        const key = [...cycle].sort().join(' ');
        if (!reported.has(key)) {
          reported.add(key);
          const first = [...cycle].sort()[0]!;
          const start = cycle.indexOf(first);
          const ordered = [...cycle.slice(start), ...cycle.slice(0, start), first];
          const firstPerson = source.people.get(first)!;
          diagnostics.error(
            firstPerson.file,
            firstPerson.yaml.lineOf(['father']) ?? firstPerson.yaml.lineOf(['mother']),
            `${first} is their own ancestor: ${ordered.join(' → ')}, each the child of the next. One of these father or mother entries is wrong.`,
          );
        }
      } else if (!state.has(parent)) {
        visit(parent);
      }
    }
    stack.pop();
    state.set(id, 'done');
  };
  for (const id of [...source.people.keys()].sort()) if (!state.has(id)) visit(id);
}

/** Finds every picture named, reporting one that cannot be found, or is not in a format that can be published. */
async function checkFiles(source: FamilySource, diagnostics: Diagnostics): Promise<Map<string, string>> {
  const files = new Map<string, string>();
  const check = async (written: string, file: string, line: number | undefined) => {
    const resolved = await resolveSourceFile(source.root, written);
    if (resolved.ok) files.set(written, resolved.path);
    else diagnostics.error(file, line, resolved.message);
  };
  for (const person of source.people.values()) {
    for (const [i, media] of (person.data.media ?? []).entries()) {
      if (media.file !== undefined) await check(media.file, person.file, person.yaml.lineOf(['media', i, 'file']));
    }
  }
  const placeLine = (...path: (string | number)[]) => source.placesYaml?.lineOf(path);
  for (const [id, place] of Object.entries(source.places)) {
    if (place.backdrop !== undefined) await check(backdropOf(place.backdrop).file, PLACES_FILE, placeLine(id, 'backdrop', ...(typeof place.backdrop === 'string' ? [] : ['file'])));
    const lists = [{ media: place.media, at: [id] }, ...source.constellations.map((c) => ({ media: wordsFor(place, c.id)?.media, at: [id, 'constellations', c.id] }))];
    for (const { media: list, at } of lists) {
      for (const [i, media] of (list ?? []).entries()) {
        if (media.file !== undefined) await check(media.file, PLACES_FILE, placeLine(...at, 'media', i, 'file'));
      }
    }
  }
  for (const [written, path] of files) {
    const problem = await pictureProblem(path);
    if (problem !== null) diagnostics.error(written, undefined, problem);
  }
  return files;
}

async function readAreas(source: FamilySource, diagnostics: Diagnostics): Promise<Map<string, BundleAreaPiece[]>> {
  const areas = new Map<string, BundleAreaPiece[]>();
  for (const id of Object.keys(source.places).sort()) {
    const written = source.places[id]!.area;
    if (written === undefined) continue;
    const line = source.placesYaml?.lineOf([id, 'area']);
    const resolved = await resolveSourceFile(source.root, written);
    const area = resolved.ok ? await readArea(resolved.path, written) : resolved;
    if (area.ok) areas.set(id, area.pieces);
    else diagnostics.error(PLACES_FILE, line, area.message);
  }
  return areas;
}

async function readAllStreets(source: FamilySource, diagnostics: Diagnostics): Promise<Map<string, StreetsFile>> {
  const streets = new Map<string, StreetsFile>();
  for (const id of Object.keys(source.places).sort()) {
    const place = source.places[id]!;
    const written = place.streets;
    if (written === undefined) continue;
    const line = source.placesYaml?.lineOf([id, 'streets']);
    if ((place.lat === undefined || place.lon === undefined) && place.area === undefined) {
      diagnostics.error(PLACES_FILE, line, `\`${id}\` has \`streets\` but no \`lat\` and \`lon\` or \`area\`, so there is no telling where its streets are. Add them, or remove \`streets\`.`);
      continue;
    }
    const resolved = await resolveSourceFile(source.root, written);
    if (!resolved.ok && resolved.missing) {
      diagnostics.error(PLACES_FILE, line, `\`${written}\` does not exist. Run \`kinlight streets\` to fetch the streets around \`${id}\` from OpenStreetMap, or remove \`streets\` from the place.`);
      continue;
    }
    const read = resolved.ok ? await readStreets(resolved.path, written, id) : resolved;
    if (read.ok) streets.set(id, read.file);
    else diagnostics.error(PLACES_FILE, line, read.message);
  }
  return streets;
}

function checkDates(source: FamilySource, ties: Tie[], diagnostics: Diagnostics, now: Date): void {
  const children = new Set<string>();
  const partnered = new Set<string>();
  const inCare = new Set<string>();
  for (const tie of ties) partnered.add(tie.a).add(tie.b);
  for (const person of source.people.values()) {
    for (const slot of ['father', 'mother'] as const) {
      const id = parentId(person.data[slot]);
      if (id !== undefined) children.add(id);
    }
    for (const ref of person.data.raised_by ?? []) {
      inCare.add(person.id);
      inCare.add(carerOf(ref).id);
    }
  }

  for (const person of source.people.values()) {
    const { data } = person;
    const born = dateOf(data.born);
    const died = dateOf(data.died);
    if (born && died && compareDates(died, born) === -1) {
      diagnostics.warn(person.file, person.yaml.lineOf(['died']), `died ${formatDate(died)} is earlier than born ${formatDate(born)}.`);
    }
    for (const slot of ['father', 'mother'] as const) {
      const parent = source.people.get(parentId(data[slot]) ?? '');
      const parentBorn = parent && dateOf(parent.data.born);
      if (born && parentBorn && compareDates(parentBorn, born) === 1) {
        diagnostics.warn(
          person.file,
          person.yaml.lineOf([slot]),
          `${slot} ${parent.id} was born ${formatDate(parentBorn)}, after this person (${formatDate(born)}).`,
        );
      }
    }
    if (source.people.size > 1) {
      const hasParent = parentId(data.father) !== undefined || parentId(data.mother) !== undefined;
      if (!hasParent && !children.has(person.id) && !partnered.has(person.id) && !inCare.has(person.id)) {
        diagnostics.warn(person.file, undefined, `${person.id} has no parents, children, partners or carers in the tree, so they would float free of the sky. Add a \`father\`, \`mother\`, \`partners\` or \`raised_by\` entry, or name them as someone's parent.`);
      }
    }
    const after = source.family.living.presumed_dead_after;
    if (data.living && data.died !== undefined) {
      diagnostics.error(person.file, person.yaml.lineOf(['died']), 'marked `living: true` and also given a `died` date. Remove whichever is wrong.');
    } else if (data.living && born && lifeStatus({ born: data.born }, after, now) === 'not-living') {
      diagnostics.warn(person.file, person.yaml.lineOf(['living']), `marked \`living: true\` but born ${formatDate(born)}, more than ${after} years ago. Is that right?`);
    }
  }
}
