import type { BundleDate, DateStyle } from '@kinlight/schema';
import { describe, expect, it } from 'vitest';
import { dateValue, eraOf, formatDate, lifespan } from '../src/core/dates.js';

describe('a date before the year 1000', () => {
  const day: BundleDate = { year: 850, month: 4, day: 7 };

  it('shows its year with no zero in front, in every style', () => {
    expect(formatDate(day)).toBe('850');
    const shown: Record<DateStyle, string> = { 'day-month-year': '7 April 850', 'month-day-year': 'April 7, 850', ap: 'April 7, 850' };
    for (const [style, text] of Object.entries(shown) as [DateStyle, string][]) {
      expect(formatDate(day, style), style).toBe(text);
      expect(formatDate({ year: 850, month: 4, qualifier: 'about' }, style), style).toBe('about April 850');
      expect(formatDate({ year: 800, to: { year: 850 } }, style), style).toBe('between 800 and 850');
    }
    expect(lifespan({ born: { year: 850 }, died: { year: 1002 } })).toBe('850 – 1002');
    expect(eraOf({ born: { year: 850 } })).toBe('about 878');
  });

  it('sorts by number, before later years', () => {
    const years: BundleDate[] = [{ year: 1066 }, { year: 85 }, { year: 850 }, day, { year: 999 }];
    expect(years.sort((a, b) => dateValue(a) - dateValue(b)).map((d) => d.year)).toEqual([85, 850, 850, 999, 1066]);
  });

  it('gives no era that would fall before the year 1', () => {
    expect(eraOf({ died: { year: 5 } })).toBe('');
  });
});
