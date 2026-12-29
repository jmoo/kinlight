/** How sure a date is. Absent means the date is stated exactly as far as it goes. */
export type DateQualifier = 'about' | 'before' | 'after';

/** A year, a year and month, or a full day. */
export interface CalendarDate {
  year: number;
  /** 1–12 */
  month?: number;
  /** 1–31 */
  day?: number;
}

/** A date as precise as the record allows. With `to`, a range of which this is the start; a range has no qualifier. */
export interface FuzzyDate extends CalendarDate {
  qualifier?: DateQualifier;
  to?: CalendarDate;
}

/** The years a date can give as a bare number. An earlier one is text, `0850`: a number has lost its leading zero. */
export const FIRST_YEAR_AS_NUMBER = 1000;
export const LAST_YEAR = 9999;

const PLAIN = '(?!0000)\\d{4}(?:-\\d{2}(?:-\\d{2})?)?';
/** The shape of a date in text, for tools that validate with the generated JSON Schema. */
export const DATE_PATTERN = `^(?:(?:(?:about|before|after) )?${PLAIN}|${PLAIN}\\.\\.${PLAIN})$`;

const CALENDAR = /^(?!0000)(\d{4})(?:-(\d{2})(?:-(\d{2}))?)?$/;
const DAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
/** The last year whose February is reckoned by the Julian rule, in which every fourth year is a leap year. */
const LAST_JULIAN_YEAR = 1752;

function daysIn(year: number, month: number): number {
  const leap = year % 4 === 0 && (year <= LAST_JULIAN_YEAR || year % 100 !== 0 || year % 400 === 0);
  return month === 2 && leap ? 29 : DAYS[month - 1]!;
}

function isCalendarDate({ year, month, day }: CalendarDate): boolean {
  if (month === undefined) return day === undefined;
  return month >= 1 && month <= 12 && (day === undefined || (day >= 1 && day <= daysIn(year, month)));
}

/**
 * Whether the parts of a date make one: each day given with its month and one that existed, and a
 * range with no qualifier that does not end before it starts. Does not check the years' bounds.
 */
export function isFuzzyDate({ qualifier, to, ...from }: FuzzyDate): boolean {
  if (!isCalendarDate(from)) return false;
  return to === undefined || (qualifier === undefined && isCalendarDate(to) && lastDay(to) >= firstDay(from));
}

function parseCalendar(text: string): CalendarDate | null {
  const match = CALENDAR.exec(text);
  if (!match) return null;
  const date: CalendarDate = { year: Number(match[1]) };
  if (match[2] === undefined) return date;
  date.month = Number(match[2]);
  if (match[3] !== undefined) date.day = Number(match[3]);
  return isCalendarDate(date) ? date : null;
}

/**
 * Reads a source-format date: `1886`, `1886-04` or `1886-04-27`, alone or after `about`, `before`
 * or `after` and one space, or a range of two such as `1865..1870`. A year is four digits, `0001` to
 * `9999`, so a number is a year from 1000 on.
 * Returns null when the text is not a date, names a day that does not exist, or is a range that ends before it starts.
 */
export function parseDate(input: string | number): FuzzyDate | null {
  const text = String(input);
  const range = text.split('..');
  if (range.length === 2) {
    const from = parseCalendar(range[0]!);
    const to = parseCalendar(range[1]!);
    return from && to && isFuzzyDate({ ...from, to }) ? { ...from, to } : null;
  }
  const match = /^(?:(about|before|after) )?(\S+)$/.exec(text);
  const date = match && parseCalendar(match[2]!);
  if (!date) return null;
  return match[1] ? { ...date, qualifier: match[1] as DateQualifier } : date;
}

function formatCalendar({ year, month, day }: CalendarDate): string {
  const pad = (n: number, digits = 2) => String(n).padStart(digits, '0');
  return [pad(year, 4), ...[month, day].filter((n) => n !== undefined).map((n) => pad(n))].join('-');
}

/** The source-format spelling of a date; `parseDate(formatDate(x))` returns `x`. */
export function formatDate(date: FuzzyDate): string {
  if (date.to) return `${formatCalendar(date)}..${formatCalendar(date.to)}`;
  return date.qualifier ? `${date.qualifier} ${formatCalendar(date)}` : formatCalendar(date);
}

/** How many years either side of the year it names an `about` date could fall. */
export const ABOUT_YEARS = 10;

/** A day as one number, `18840427`, so days compare as numbers. */
export type DayNumber = number;

const dayNumber = (year: number, month: number, day: number): DayNumber => year * 10_000 + month * 100 + day;
const firstDay = (date: CalendarDate) => dayNumber(date.year, date.month ?? 1, date.day ?? 1);
const lastDay = ({ year, month = 12, day = daysIn(year, month) }: CalendarDate) => dayNumber(year, month, day);

function dayBefore({ year, month = 1, day = 1 }: CalendarDate): DayNumber {
  if (day > 1) return dayNumber(year, month, day - 1);
  return month > 1 ? lastDay({ year, month: month - 1 }) : lastDay({ year: year - 1 });
}

function dayAfter({ year, month = 12, day = daysIn(year, month) }: CalendarDate): DayNumber {
  if (day < daysIn(year, month)) return dayNumber(year, month, day + 1);
  return month < 12 ? firstDay({ year, month: month + 1 }) : firstDay({ year: year + 1 });
}

/** The same date in another year, or the last day of its month where that year has no such day. */
function inYear({ month, day }: CalendarDate, year: number): CalendarDate {
  if (month === undefined || day === undefined) return { year, month };
  return { year, month, day: Math.min(day, daysIn(year, month)) };
}

/** The first and last day a date could fall on. `first` is `-Infinity` for a `before` date, and `last` is `Infinity` for an `after` date. */
export function dateSpan(date: FuzzyDate): { first: DayNumber; last: DayNumber } {
  switch (date.qualifier) {
    case undefined:
      return { first: firstDay(date), last: lastDay(date.to ?? date) };
    case 'about':
      return { first: firstDay(inYear(date, date.year - ABOUT_YEARS)), last: lastDay(inYear(date, date.year + ABOUT_YEARS)) };
    case 'before':
      return { first: -Infinity, last: dayBefore(date) };
    case 'after':
      return { first: dayAfter(date), last: Infinity };
  }
}

/** -1 when `a` is certainly before `b`, 1 when it is certainly after, and undefined when the days they could fall on overlap. */
export function compareDates(a: FuzzyDate, b: FuzzyDate): -1 | 1 | undefined {
  const x = dateSpan(a);
  const y = dateSpan(b);
  if (x.last < y.first) return -1;
  if (x.first > y.last) return 1;
  return undefined;
}
