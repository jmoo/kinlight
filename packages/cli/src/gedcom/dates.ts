import { dateSpan, formatDate, isFuzzyDate, parseDate, type CalendarDate, type DayNumber, type FuzzyDate } from '@kinlight/schema';

const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
const NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** A GEDCOM date read: as Kinlight's format has it, or why that format cannot. */
export type ReadDate = { ok: true; date: FuzzyDate; words: string } | { ok: false; why: string };

const no = (why: string): ReadDate => ({ ok: false, why });
const NOT_A_DATE = 'it is not a date in GEDCOM’s form';

const inWords = ({ year, month, day }: CalendarDate) => [day, month && NAMES[month - 1], String(year)].filter(Boolean).join(' ');

const plain = (value: string): string => value.toUpperCase().replace(/\s+/g, ' ').trim();
const calendarless = (text: string): string => text.replace(/^(?:@#DGREGORIAN@|GREGORIAN )\s*/, '').trim();
const OTHER_CALENDAR = /^@#D|^(?:JULIAN|FRENCH_R|HEBREW|_\w+) /;

/** Whether a `DATE` value names a calendar other than the Gregorian, whose years are not to be compared with its own. */
export const namesOtherCalendar = (value: string): boolean => OTHER_CALENDAR.test(calendarless(plain(value)));

const HEBREW_MONTHS = ['TSH', 'CSH', 'KSL', 'TVT', 'SHV', 'ADR', 'ADS', 'NSN', 'IYR', 'SVN', 'TMZ', 'AAV', 'ELL'];
const FRENCH_MONTHS = ['VEND', 'BRUM', 'FRIM', 'NIVO', 'PLUV', 'VENT', 'GERM', 'FLOR', 'PRAI', 'MESS', 'THER', 'FRUC', 'COMP'];

/** Where in the value of a `DATE` a date can start: at its start, or after the word that says how sure or what span it is. */
const DATE_STARTS = '(?<=^(?:(?:ABT|CAL|EST|BEF|AFT|BET|FROM|TO)\\.? )?| (?:AND|TO) )';
const DAY = '(?:0?[1-9]|[12]\\d|3[01])';

/** A date of another calendar, by its escape in 5.5.1 or its word in 7.0, with what to add to its year for the Gregorian year by whose end it is certainly over. */
const OTHER_CALENDARS = (
  [
    ['@#DJULIAN@|JULIAN', MONTHS, 1],
    ['@#DHEBREW@|HEBREW', HEBREW_MONTHS, -3760],
    ['@#DFRENCH R@|FRENCH_R', FRENCH_MONTHS, 1792],
  ] as const
).map(([name, months, yearsOn]) => ({ pattern: new RegExp(`${DATE_STARTS}(?:${name}) (?:(?:${DAY} )?(?:${months.join('|')}) )?(\\d{1,4})(?:\\/\\d\\d)?(?![\\w/])`, 'g'), yearsOn }));

/**
 * The value of a `DATE` with each date of another calendar made the Gregorian year by whose end it is
 * certainly over. Only a year, with a month of that calendar or none, is a date of it: anything else is left as it is.
 */
export const inGregorianYears = (value: string): string =>
  OTHER_CALENDARS.reduce((text, { pattern, yearsOn }) => text.replace(pattern, (_, year: string) => String(Number(year) + yearsOn).padStart(4, '0')), plain(value));

function readCalendar(text: string): CalendarDate | string {
  const words = calendarless(text);
  if (OTHER_CALENDAR.test(words)) return 'it is in another calendar';
  if (/(?:B\.?\s?C\.?|BCE)$/.test(words)) return 'it is before the year 1';
  if (/\d\/\d+$/.test(words)) return 'it gives two years';
  const [, day, month, year] = /^(?:(?:(\d{1,2}) )?([A-Z]{3}) )?(\d{1,4})$/.exec(words) ?? [];
  if (year === undefined) return NOT_A_DATE;
  if (year.length < 3) return 'its year has fewer than three figures';
  const date: CalendarDate = { year: Number(year) };
  if (month !== undefined) {
    if (!MONTHS.includes(month)) return NOT_A_DATE;
    date.month = MONTHS.indexOf(month) + 1;
  }
  if (day !== undefined) date.day = Number(day);
  return parseDate(formatDate(date)) ? date : 'there is no such day';
}

const QUALIFIERS = { ABT: 'about', CAL: 'about', EST: 'about', BEF: 'before', AFT: 'after' } as const;

/** Reads the value of a `DATE` line. */
export function readDate(value: string): ReadDate {
  const text = plain(value);
  if (text === '') return no('it is empty');
  if (text.includes('(')) return no('it is a phrase');

  const [, open, start, end] = /^(BET|FROM) (.+?) (?:AND|TO) (.+)$/.exec(text) ?? [];
  if (open !== undefined) {
    const from = readCalendar(start!);
    const to = readCalendar(end!);
    if (typeof from === 'string') return no(from);
    if (typeof to === 'string') return no(to);
    const date = { ...from, to };
    if (!isFuzzyDate(date)) return no('it ends before it starts');
    return { ok: true, date, words: open === 'BET' ? dateInWords(date) : `${inWords(from)} to ${inWords(to)}` };
  }
  if (/^(?:FROM|TO) /.test(text)) return no('it gives only one end of a span of time');

  const [, word, rest] = /^(ABT|CAL|EST|BEF|AFT)\.? (.+)$/.exec(text) ?? [];
  const date = readCalendar(rest ?? text);
  if (typeof date === 'string') return no(date);
  if (word === undefined) return { ok: true, date, words: inWords(date) };
  const qualifier = QUALIFIERS[word as keyof typeof QUALIFIERS];
  return { ok: true, date: { ...date, qualifier }, words: `${qualifier} ${inWords(date)}` };
}

/** The first day that a date with no last day, `AFT x` or `FROM x`, could fall on. `Infinity` for a value that is not one. */
export function firstOfOpen(value: string): DayNumber {
  const [, word, rest] = /^(AFT|FROM)\.? (.+)$/.exec(plain(value)) ?? [];
  const date = readCalendar(rest ?? '');
  if (typeof date === 'string') return Infinity;
  return dateSpan(word === 'AFT' ? { ...date, qualifier: 'after' } : date).first;
}

const writeCalendar = ({ year, month, day }: CalendarDate) => [day, month && MONTHS[month - 1], String(year).padStart(3, '0')].filter(Boolean).join(' ');

/** A date as words in a sentence, such as `about April 1886`. */
export function dateInWords(date: FuzzyDate): string {
  if (date.to) return `between ${inWords(date)} and ${inWords(date.to)}`;
  return [date.qualifier, inWords(date)].filter(Boolean).join(' ');
}

/** A date as the value of a GEDCOM 5.5.1 `DATE` line. `readDate(writeDate(d))` gives back `d`. */
export function writeDate(date: FuzzyDate): string {
  if (date.to) return `BET ${writeCalendar(date)} AND ${writeCalendar(date.to)}`;
  switch (date.qualifier) {
    case undefined:
      return writeCalendar(date);
    case 'about':
      return `ABT ${writeCalendar(date)}`;
    case 'before':
      return `BEF ${writeCalendar(date)}`;
    case 'after':
      return `AFT ${writeCalendar(date)}`;
  }
}
