import { rm } from 'node:fs/promises';
import type { BundleTie, FuzzyDate } from '@kinlight/schema';
import { describe, expect, it } from 'vitest';
import { ged, published, runImport } from './gedcom.js';

const TAGS = ['ENGA', 'MARR', 'DIV', 'ANUL'] as const;
const KIND = { ENGA: 'engaged', MARR: 'married' } as const;

type Form = 'Y' | 'exact' | 'ABT' | 'BEF' | 'AFT' | 'BET';
const FORMS: readonly Form[] = ['Y', 'exact', 'ABT', 'BEF', 'AFT', 'BET'];
/** The years a `BET` date runs for. */
const BETWEEN = 14;
/** The years between one event and the next: fewer than an `ABT` date can be out by, and more. */
const [CLOSE, APART] = [1, 12];

interface Told {
  tag: (typeof TAGS)[number];
  form: Form;
  year: number;
}

/** The events in the order they happened, and as the file has them in each of its families. */
interface Case {
  events: Told[];
  families: Told[][];
  reversed: boolean;
}

function sequences(most: number, tags: readonly Told['tag'][], forms: readonly Form[], step: number, before: Told[] = []): Told[][] {
  if (before.length === most) return [];
  return tags.flatMap((tag) => forms.map((form) => ({ tag, form, year: 1901 + before.length * step }))).flatMap((told) => [[...before, told], ...sequences(most, tags, forms, step, [...before, told])]);
}

/** Each sequence in one family, but for those of more than `whole` events, and cut in two at every point, in order and with the whole file the other way round. */
const casesOf = (all: Told[][], whole = Infinity): Case[] =>
  all.flatMap((events) =>
    events.flatMap((_, cut) =>
      (cut === 0 && events.length > whole ? [] : [false, true]).map((reversed) => {
        const listed = reversed ? [...events].reverse() : events;
        return { events, reversed, families: [listed.slice(0, cut), listed.slice(cut)].filter((some) => some.length > 0) };
      }),
    ),
  );

const dateLine = ({ form, year }: Told) => (form === 'exact' ? `${year}` : form === 'BET' ? `BET ${year} AND ${year + BETWEEN}` : `${form} ${year}`);
const letters = (n: number): string => (n < 26 ? '' : letters(Math.floor(n / 26))) + String.fromCharCode(97 + (n % 26));
const eventLines = (told: Told) => (told.form === 'Y' ? `1 ${told.tag} Y\n` : `1 ${told.tag}\n2 DATE ${dateLine(told)}\n`);
const inWords = ({ families, reversed }: Case) => `${families.map((some) => some.map((told) => `${told.tag} ${told.form === 'Y' ? 'Y' : dateLine(told)}`).join(', ')).join(' | ')}${reversed ? ' (the last first)' : ''}`;

const isEnding = ({ tag }: Told) => tag === 'DIV' || tag === 'ANUL';
/** Without an `ended`, or with one that says only that one of them died, a tie is shown as one that stands. */
const stands = (tie: BundleTie) => tie.to === undefined && (tie.ended === undefined || tie.ended === 'death');

/** The first and last years an event could have happened in, or undefined when nothing says. */
function yearsOf({ form, year }: Pick<Told, 'form' | 'year'>): { first: number; last: number } | undefined {
  switch (form) {
    case 'Y':
      return undefined;
    case 'exact':
      return { first: year, last: year };
    case 'ABT':
      return { first: year - 10, last: year + 10 };
    case 'BEF':
      return { first: -Infinity, last: year - 1 };
    case 'AFT':
      return { first: year + 1, last: Infinity };
    case 'BET':
      return { first: year, last: year + BETWEEN };
  }
}
const formOf = ({ qualifier, to }: FuzzyDate): Form => (to ? 'BET' : qualifier === 'about' ? 'ABT' : qualifier === 'before' ? 'BEF' : qualifier === 'after' ? 'AFT' : 'exact');

/** Whether every ending is dated, and could not have come on or after the first day of what began in these years. */
const isAfterAll = (began: { first: number } | undefined, endings: readonly Told[]) => endings.every((ending) => began !== undefined && (yearsOf(ending)?.last ?? Infinity) < began.first);

/** The ties a sky shows of each case, when the husbands and the wives have died or not. Throws when the folder has an error in it. */
async function tiesOf(cases: readonly Case[], husbandDied: boolean, wifeDied: boolean): Promise<BundleTie[][]> {
  const died = (is: boolean) => (is ? '1 DEAT Y\n' : '');
  const records = cases.map(({ families }, i) => {
    const people = `0 @H${i}@ INDI\n1 NAME h${letters(i)}\n${died(husbandDied)}0 @W${i}@ INDI\n1 NAME w${letters(i)}\n${died(wifeDied)}`;
    // The second family has the two the other way round.
    return people + families.map((events, n) => `0 @F${i}N${n}@ FAM\n1 ${n ? 'WIFE' : 'HUSB'} @H${i}@\n1 ${n ? 'HUSB' : 'WIFE'} @W${i}@\n${events.map(eventLines).join('')}`).join('');
  });
  const { code, out, dir, parent } = await runImport(ged(records.join('')));
  expect(code, out.text()).toBe(0);
  const { ties } = await published(dir);
  await rm(parent, { recursive: true });
  const found = new Map<string, BundleTie[]>();
  for (const tie of ties) (found.get(tie.a) ?? found.set(tie.a, []).get(tie.a)!).push(tie);
  return cases.map((_, i) => found.get(`h${letters(i)}`) ?? []);
}

/** The rules that the ties shown of a case break. */
function broken({ events }: Case, ties: BundleTie[], husbandDied: boolean, wifeDied: boolean): string[] {
  const rules: string[] = [];
  const endings = events.filter(isEnding);
  const inFull = husbandDied && wifeDied;
  for (const tie of ties.filter(stands)) {
    const began = events.filter(({ tag }) => !isEnding({ tag } as Told) && KIND[tag as keyof typeof KIND] === tie.kind).map(yearsOf);
    if (endings.length > 0 && !began.some((years) => isAfterAll(years, endings))) rules.push('a tie stands that no event of the couple certainly began after every ending');
    if (inFull && endings.length > 0 && !(tie.from && isAfterAll(yearsOf({ form: formOf(tie.from), year: tie.from.year }), endings))) rules.push('a tie stands from a day that is not certainly after every ending');
  }
  const standing = ties.filter((tie) => tie.kind === 'married' && stands(tie));
  if (events.some(({ tag }) => tag === 'MARR') && endings.length === 0 && standing.length !== 1) rules.push('a couple who married and never parted has no marriage that stands');
  if (husbandDied !== wifeDied && ties.some((tie) => tie.from ?? tie.to ?? tie.note ?? tie.ended)) rules.push('more than the kind of tie is shown of a couple with a living partner');

  const [first, end, second, ...more] = events.filter(({ tag }) => tag !== 'ENGA');
  if (first?.tag !== 'MARR' || !end || !isEnding(end) || second?.tag !== 'MARR' || more.length > 0 || [first, end, second].some(({ form }) => form !== 'exact')) return rules;
  const wanted = inFull ? [{ from: first.year, ended: true }, { from: second.year, ended: false }] : [{ ended: false }];
  const got = ties.filter(({ kind }) => kind === 'married').map(({ from, ended }) => ({ ...(from && { from: from.year }), ended: ended !== undefined }));
  if (JSON.stringify(got) !== JSON.stringify(wanted)) rules.push('a marriage, an ending and a later marriage are not two marriages');
  return rules;
}

const AT_ONCE = 4000;

const SETS: readonly [string, Case[]][] = [
  ['up to 4 events, dated by the year or not at all', casesOf(sequences(4, TAGS, ['Y', 'exact'], CLOSE))],
  ['up to 3 events, with every form of date', casesOf(sequences(3, ['ENGA', 'MARR', 'DIV'], FORMS, APART), 2)],
  ['2 events a year apart, with every form of date', casesOf(sequences(2, TAGS, FORMS, CLOSE))],
];

describe('every way to tell of a couple, in one family record and in two', () => {
  for (const [name, set] of SETS) {
    // With one of each, fewer events are enough: only what is held back differs from both living.
    for (const [who, husbandDied, wifeDied, most] of [['both living', false, false, 4], ['both dead', true, true, 4], ['one of each', true, false, 2]] as const) {
      const cases = set.filter(({ events }) => events.length <= most);
      // One test for each lot of cases: a test that runs for a minute or more fails the whole run on a slow machine.
      const parts = Math.ceil(cases.length / AT_ONCE);
      for (let part = 0; part < parts; part++) {
        it(`shows a tie that stands only when every ending is dated and certainly before it began: ${name}, ${who} (${part + 1} of ${parts})`, async () => {
          const some = cases.slice(part * AT_ONCE, (part + 1) * AT_ONCE);
          const all = await tiesOf(some, husbandDied, wifeDied);
          const wrong = new Map<string, string[]>();
          some.forEach((one, i) => {
            for (const rule of broken(one, all[i]!, husbandDied, wifeDied)) (wrong.get(rule) ?? wrong.set(rule, []).get(rule)!).push(`${inWords(one)} gave ${JSON.stringify(all[i]!.map(({ a: _a, b: _b, ...tie }) => tie))}`);
          });
          expect(Object.fromEntries([...wrong].map(([rule, list]) => [rule, { count: list.length, first: list.slice(0, 5) }]))).toEqual({});
        }, 120_000);
      }
    }
  }
});
