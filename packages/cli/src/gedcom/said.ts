import { dateSpan, type DayNumber } from '@kinlight/schema';
import { firstOfOpen, inGregorianYears, namesOtherCalendar, readDate } from './dates.js';
import { childOf, childrenOf, type Line } from './read.js';
import { oneLineOf } from './text.js';

type Said = 'nothing' | 'denies' | 'happened';

/** What an event says of itself. Its `TYPE`, a note or a source only says something about it. */
const OWN_TAGS = ['DATE', 'PLAC', 'AGE', 'CAUS'];

const NOTHING = new Set([
  'unknown', 'unk', 'not known', 'not recorded', 'n/a', 'na', 'nil', 'none', 'no', 'n', 'tbd', 'private', 'hidden', 'restricted', 'withheld', 'redacted', 'confidential', 'undisclosed', 'not applicable', 'not available',
]);
const NOT_A_COUPLE = ['not married', 'unmarried', 'never married', 'single', 'not engaged', 'never engaged'];
const ALIVE = ['alive', 'living', 'lives', 'not dead', 'not deceased', 'lebt', 'lebend', 'vivant', 'vivante', 'en vie', 'vivo', 'viva', 'levende', 'in leven', 'present'];
const ALIVE_WORDS = new RegExp(`(?<!\\p{L})(?:${ALIVE.join('|')})(?!\\p{L})`, 'iu');
/** What stands where a place should be and names none. */
const NO_PLACE = new Set([...NOT_A_COUPLE, ...ALIVE, 'still living', 'still alive']);

/** The years after which nobody is still living, with nothing more known of them. */
const LONGEST_LIFE = 110;

const spaced = (value: string): string => oneLineOf(value.replaceAll('_', ' '));

/** The value in small letters, without the brackets, quotes and stops around it. */
const bare = (value: string): string =>
  spaced(value)
    .toLowerCase()
    .replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');

const beginsWith = (text: string, word: string): boolean => text.startsWith(word) && !/^\p{L}/u.test(text.slice(word.length));
const saysNothing = (text: string): boolean => NOTHING.has(text) || !/\p{L}|[^\P{N}0]/u.test(text);

/** The lines that hold an event's own values: each with the 7.0 `PHRASE` under it, and none that is empty. */
export function ownLines(event: Line): Line[] {
  return OWN_TAGS.flatMap((tag) => childrenOf(event, tag))
    .flatMap((line) => [line, ...childrenOf(line, 'PHRASE')])
    .filter(({ value }) => oneLineOf(value) !== '')
    .sort((a, b) => a.at - b.at);
}

export const isYes = (event: Line): boolean => /^y(?:es)?$/i.test(event.value.trim());
export const isNo = (event: Line): boolean => /^no?$/i.test(event.value.trim());

// Deaths

/**
 * Whether the value of a `DATE` proves that what it dates has happened. A day, month or year, exact
 * or approximate, has to have begun. A span, or a day that something came before, has to be over.
 * A time that someone was last known of has to be longer ago than anyone lives.
 */
export function isCertainlyPast(value: string, today: DayNumber): boolean {
  const date = inGregorianYears(value);
  const read = readDate(date);
  if (!read.ok) return firstOfOpen(date) < today - LONGEST_LIFE * 10_000;
  const { qualifier, to, ...stated } = read.date;
  if (to === undefined && (qualifier === undefined || qualifier === 'about')) return dateSpan(stated).first <= today;
  return dateSpan(read.date).last <= today || firstOfOpen(date) < today - LONGEST_LIFE * 10_000;
}

const datesIn = (value: string) => {
  const read = readDate(inGregorianYears(value));
  return read.ok ? [read.date] : [];
};

/** The `DEAT` lines of a person that each prove a death. None when any line of the record denies it. */
export function provenDeaths(person: Line, today: DayNumber): Line[] {
  const deaths = childrenOf(person, 'DEAT');
  const isDenied = (death: Line) => isNo(death) || [death, ...childrenOf(death, 'DATE').flatMap((date) => [date, ...childrenOf(date, 'PHRASE')])].some(({ value }) => ALIVE_WORDS.test(spaced(value)));
  if (childrenOf(person, 'NO').some(({ value }) => value.trim().toUpperCase() === 'DEAT') || deaths.some(isDenied)) return [];
  // A date before the person was born stands for one that is not known, as some programs write it.
  const born = childrenOf(person, 'BIRT')
    .flatMap((birth) => childrenOf(birth, 'DATE'))
    .flatMap(({ value }) => datesIn(value))
    .reduce((latest, birth) => Math.max(latest, dateSpan(birth).first), -Infinity);
  const isBeforeBirth = (value: string) => datesIn(value).some((date) => dateSpan(date).last < born);
  return deaths.filter((death) => !isMarked(death) && (isYes(death) || childrenOf(death, 'DATE').some(({ value }) => isCertainlyPast(value, today) && !isBeforeBirth(value))));
}

// Couples

function dateSays(value: string, today: DayNumber): Said {
  const read = readDate(value);
  if (read.ok) return dateSpan(read.date).first <= today ? 'happened' : 'nothing';
  const latest = namesOtherCalendar(value) ? Infinity : Math.floor(today / 10_000);
  const years = [...value.matchAll(/(?<!\d)\d{3,4}(?!\d)/g)].map(([year]) => Number(year));
  return years.some((year) => year > 0 && year <= latest) ? 'happened' : 'nothing';
}

function says({ tag, value }: Line, isDate: boolean, today: DayNumber): Said {
  const text = bare(value);
  if (NOT_A_COUPLE.some((word) => beginsWith(text, word))) return 'denies';
  if (saysNothing(text) || (tag === 'PLAC' && NO_PLACE.has(text))) return 'nothing';
  return isDate ? dateSays(value, today) : 'happened';
}

function ownSays(event: Line, today: DayNumber): Said[] {
  const dates = new Set(childrenOf(event, 'DATE').flatMap((date) => [date, ...childrenOf(date, 'PHRASE')]));
  return ownLines(event).map((line) => says(line, dates.has(line), today));
}

/** Whether the file says, on the line of a couple's event or under it, that it did not happen. */
export const isDenied = (event: Line, today: DayNumber): boolean => isNo(event) || says(event, false, today) === 'denies' || ownSays(event, today).includes('denies');

/** Whether something in a couple's event says that it happened, whatever else denies it. */
export const isVouchedFor = (event: Line, today: DayNumber): boolean => isYes(event) || ownSays(event, today).includes('happened');

/** Whether the file says that a couple's event happened. One that it leaves in doubt did not. */
export const happened = (event: Line, today: DayNumber): boolean => isVouchedFor(event, today) && !isDenied(event, today);

/** Whether a tie ended. An ending that the file leaves in doubt did happen, since a sky shows less of a tie that is over. */
export const ended = (event: Line): boolean => !isNo(event) && !ownLines(event).some(({ value }) => ['not divorced', 'never divorced'].includes(bare(value)));

// Places and marks

/** The line of an event's place, when it has one that names a place. */
export function placeOf(event: Line): Line | undefined {
  const line = childOf(event, 'PLAC');
  const text = bare(line?.value ?? '');
  return saysNothing(text) || NO_PLACE.has(text) ? undefined : line;
}

/** Whether a record or an event is marked as not for others to see. */
export const isMarked = (line: Line): boolean => privateMarks(line).length > 0;
export const privateMarks = (line: Line): Line[] => childrenOf(line, 'RESN').filter(({ value }) => /confidential|privacy/i.test(value));
