import type { BundleDate, BundlePerson, DateStyle } from '@kinlight/schema';

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

/** The months that are abbreviated when a day follows; the rest are spelled out. */
const SHORT_MONTHS: Record<number, string> = { 1: 'Jan.', 2: 'Feb.', 8: 'Aug.', 9: 'Sept.', 10: 'Oct.', 11: 'Nov.', 12: 'Dec.' };

type Calendar = NonNullable<BundleDate['to']>;

function formatCalendar({ year, month, day }: Calendar, style: DateStyle | undefined): string {
  const name = month === undefined || style === undefined ? undefined : MONTHS[month - 1];
  if (name === undefined) return String(year);
  if (day === undefined) return `${name} ${year}`;
  switch (style) {
    case 'ap':
      return `${SHORT_MONTHS[month!] ?? name} ${day}, ${year}`;
    case 'month-day-year':
      return `${name} ${day}, ${year}`;
    default:
      return `${day} ${name} ${year}`;
  }
}

/**
 * The year alone: "1884", "about 1783", "between 1865 and 1870". With a `style`, as much of the
 * date as is known: "11 October 1884", "about March 1783".
 */
export function formatDate(date: BundleDate, style?: DateStyle): string {
  const text = formatCalendar(date, style);
  if (date.to) {
    const end = formatCalendar(date.to, style);
    return end === text ? text : `between ${text} and ${end}`;
  }
  return date.qualifier ? `${date.qualifier} ${text}` : text;
}

/** "1884 – 1962", "born about 1783", "died before 1880", or "" when neither date is known. A `style` writes the dates in full. */
export function lifespan(person: Pick<BundlePerson, 'born' | 'died'>, style?: DateStyle): string {
  const { born, died } = person;
  if (born && died) return `${formatDate(born, style)} – ${formatDate(died, style)}`;
  if (born) return `born ${formatDate(born, style)}`;
  if (died) return `died ${formatDate(died, style)}`;
  return '';
}

/** The year a date names, or the middle one of a range. */
export const yearOf = (date: BundleDate): number => (date.to ? Math.round((date.year + date.to.year) / 2) : date.year);

/**
 * The time the caption sets a life in: "about 1912", 28 years after birth but not after death,
 * or else 10 years before death. "" for the living and when neither year is known.
 */
export function eraOf(person: Pick<BundlePerson, 'born' | 'died' | 'living'>): string {
  if (person.living) return '';
  const born = person.born && yearOf(person.born);
  const died = person.died && yearOf(person.died);
  const year = born !== undefined ? Math.min(born + 28, died ?? Infinity) : died !== undefined ? died - 10 : null;
  return year !== null && year > 0 ? `about ${year}` : '';
}

/** A sortable number for a date: year, then month, then day. Unknown parts count as the middle, and a range as the middle of its ends. */
export function dateValue(date: BundleDate): number {
  const value = ({ year, month, day }: Calendar) => year + ((month ?? 6.5) - 1) / 12 + ((day ?? 15) - 1) / 372;
  return date.to ? (value(date) + value(date.to)) / 2 : value(date);
}
