import { formatDate, OWN_KEY_PREFIX, parseDate, SOURCE_FORMAT_VERSION } from '@kinlight/schema';

/**
 * What the values of a version 1 file become in version 2, on plain data. `migrate.ts` makes the
 * same changes to the text; the two must agree before a file is written.
 */

type Fields = Record<string, unknown>;
type Path = (string | number)[];

const isFields = (value: unknown): value is Fields => typeof value === 'object' && value !== null && !Array.isArray(value);
const words = (value: unknown): string | undefined => (typeof value === 'string' || typeof value === 'number' ? String(value) : undefined);

const MARKS: Record<string, string> = { '~': 'about', '<': 'before', '>': 'after' };

/**
 * A version 1 date in version 2's words, the text itself, trimmed, when it has no mark, or null when
 * it is not a date. A year of three digits gains its zero.
 */
export function newDate(written: string): string | null {
  const text = written.trim().replace(/^([~<>]?\s*)(?=\d{3}(?:-|$))/, (mark) => `${mark}0`);
  const mark = MARKS[text[0] ?? ''];
  const date = parseDate(mark ? `${mark} ${text.slice(1).trim()}` : text);
  if (!date) return null;
  return mark ? formatDate(date) : text;
}

function convertDates(map: Fields, keys: readonly string[]): Fields {
  const out = { ...map };
  for (const key of keys) {
    const written = words(out[key]);
    const date = written === undefined ? null : newDate(written);
    if (date !== null && date !== written) out[key] = date;
  }
  return out;
}

function renamed(map: unknown, from: string, to: string): unknown {
  if (!isFields(map) || !Object.hasOwn(map, from) || Object.hasOwn(map, to)) return map;
  const { [from]: value, ...rest } = map;
  return { ...rest, [to]: value };
}

function eachIn(map: Fields, key: string, convert: (entry: unknown) => unknown): Fields {
  const list = map[key];
  return Array.isArray(list) ? { ...map, [key]: list.map(convert) } : map;
}

const convertMedia = (map: Fields) => eachIn(map, 'media', (entry) => renamed(entry, 'link', 'url'));

/** A partner or a carer, with the `kind` that used to go without saying: `married` for a partner. */
function convertTie(entry: unknown, unsaid: 'married' | 'guardian'): unknown {
  const bare = words(entry);
  if (bare !== undefined) return { id: bare, kind: unsaid };
  if (!isFields(entry) || words(entry.id) === undefined) return entry;
  const tie = convertDates(Object.hasOwn(entry, 'kind') ? entry : { ...entry, kind: unsaid }, ['from', 'to']);
  return unsaid === 'married' && tie.kind === 'former' ? { ...tie, kind: 'married', ended: 'unknown' } : tie;
}

export function convertPerson(value: unknown): unknown {
  if (!isFields(value)) return value;
  let person = convertDates(value, ['born', 'died']);
  person = eachIn(person, 'partners', (entry) => convertTie(entry, 'married'));
  person = eachIn(person, 'raised_by', (entry) => convertTie(entry, 'guardian'));
  person = eachIn(person, 'places', (entry) => renamed(entry, 'place', 'id'));
  person = renamed(convertMedia(person), 'evidence', 'evidence_note') as Fields;
  if (typeof person.consent !== 'boolean') return person;
  const { consent, ...rest } = person;
  return consent ? { ...rest, publish: 'full' } : rest;
}

function convertPlace(value: unknown): unknown {
  if (!isFields(value)) return value;
  let place = Object.hasOwn(value, 'name') && !Object.hasOwn(value, 'kind') ? { ...value, kind: 'town' } : value;
  if (Object.hasOwn(place, 'backdrop_credit')) {
    if (words(place.backdrop) === undefined) place = renamed(place, 'backdrop_credit', `${OWN_KEY_PREFIX}backdrop_credit`) as Fields;
    else {
      const { backdrop, backdrop_credit, ...rest } = place;
      place = { ...rest, backdrop: { file: backdrop, credit: backdrop_credit } };
    }
  }
  return convertMedia(eachIn(place, 'maps', (map) => renamed(map, 'image', 'file')));
}

export function convertPlaces(value: unknown): unknown {
  return isFields(value) ? Object.fromEntries(Object.entries(value).map(([id, place]) => [id, convertPlace(place)])) : value;
}

/** `constellations` are the ids in the order the file has them, which an object does not keep for ids that are numbers. */
export function convertFamily(value: unknown, constellations: readonly string[]): unknown {
  if (!isFields(value)) return value;
  const family: Fields = { ...value, kinlight: SOURCE_FORMAT_VERSION };
  const show = words(family.living);
  if (show !== undefined) family.living = { show: show === 'brief' ? 'tagline' : show };
  const map = family.constellations;
  if (isFields(map)) family.constellations = constellations.map((id) => ({ id, ...(map[id] as Fields) }));
  return family;
}

/** The path to the first place two values differ, or null when they are the same. The order of keys does not count. */
export function difference(a: unknown, b: unknown, path: Path = []): Path | null {
  if (Array.isArray(a) && Array.isArray(b)) {
    for (let i = 0; i < Math.max(a.length, b.length); i++) {
      const found = i < a.length && i < b.length ? difference(a[i], b[i], [...path, i]) : [...path, i];
      if (found) return found;
    }
    return null;
  }
  if (isFields(a) && isFields(b)) {
    for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) {
      const found = Object.hasOwn(a, key) && Object.hasOwn(b, key) ? difference(a[key], b[key], [...path, key]) : [...path, key];
      if (found) return found;
    }
    return null;
  }
  return Object.is(a, b) ? null : path;
}
