import { dateSpan, formatDate, type FuzzyDate, type TieEnd, type TieKind } from '@kinlight/schema';
import { dateInWords } from './dates.js';
import { childOf, type Line } from './read.js';
import { oneLineOf } from './text.js';
import { END_TYPE, TIE_TYPE } from './words.js';

export interface Tie {
  kind?: TieKind;
  ended?: TieEnd;
  from?: FuzzyDate;
  to?: FuzzyDate;
  notes: string[];
  /** The marriage that an engagement came to. */
  became?: Tie;
  /** The ending that it is known only from. */
  stray?: Told[];
  /** Ended by something the file marks as private, so that it cannot be written and nothing may be shown to stand in its place. */
  secret?: boolean;
}

export type CoupleEvent = { is: 'start'; kind?: TieKind } | { is: 'end'; ended?: TieEnd; ofMarriage: boolean };

/** An event of a couple that is taken to have happened. */
export interface Told {
  event: Line;
  said: CoupleEvent;
  date?: FuzzyDate;
  /** The notes on it. */
  note: string;
  /** Whether the file marks it or its family as private. */
  secret: boolean;
}

/** Something of one tie that is written as part of another. */
export interface Joined {
  why: 'ceremonies' | 'engagements' | 'endings' | 'engagement' | 'repeats' | 'ending';
  /** The tie it went into. */
  into: Tie;
  events: Told[];
  /** The engagement that is no longer a tie of its own. */
  tie?: Tie;
  /** The ties that are no longer written as the file has them, in words. */
  ties?: string[];
}

const sameText = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
const keyOf = <K extends string>(words: Record<K, string>, text: string): K | undefined => (Object.keys(words) as K[]).find((key) => sameText(words[key], text));

export const typeOf = (event: Line): string => oneLineOf(childOf(event, 'TYPE')?.value ?? '');

/** Words, without their accents, that name the end of a tie wherever they are in the `TYPE` of an event. */
const END_WORDS: readonly [RegExp, TieEnd][] = [
  [/divorc|scheid|skilsm/i, 'divorce'],
  [/annul/i, 'annulment'],
  [/separat|seper|trenn|estrang/i, 'separation'],
  [/dissol|\bended\b/i, 'unknown'],
];

/** How a tie ended, by what another program calls the event that ended it. */
export function endNamed(type: string): TieEnd | undefined {
  const plain = type.normalize('NFKD').replace(/\p{M}/gu, '');
  return END_WORDS.find(([words]) => words.test(plain))?.[1];
}

/** Whether what an event is, is said by its `TYPE`. */
export const isNamedByType = ({ tag }: Line): boolean => tag === 'EVEN' || tag === 'FACT';

/** What a line under a family says of its two partners as a couple, or undefined. */
export function coupleEvent(line: Line): CoupleEvent | undefined {
  switch (line.tag) {
    case 'MARR':
      return { is: 'start', kind: 'married' };
    case 'ENGA':
      return { is: 'start', kind: 'engaged' };
    case 'DIV':
    case 'DIVF':
      return { is: 'end', ended: 'divorce', ofMarriage: true };
    case 'ANUL':
      return { is: 'end', ended: 'annulment', ofMarriage: true };
    case '_DIV':
      return { is: 'end', ended: 'divorce', ofMarriage: true };
    case '_MEND':
      return { is: 'end', ended: 'unknown', ofMarriage: true };
    case '_SEPR':
    case '_SEPARATED':
      return { is: 'end', ended: 'separation', ofMarriage: false };
    case 'EVEN':
    case 'FACT': {
      const type = typeOf(line);
      const kind = keyOf(TIE_TYPE, type);
      if (kind !== undefined) return kind === 'unsaid' ? { is: 'start' } : { is: 'start', kind };
      const end = keyOf(END_TYPE, type) ?? endNamed(type);
      if (end === undefined) return undefined;
      return end === 'unsaid' ? { is: 'end', ofMarriage: false } : { is: 'end', ended: end, ofMarriage: false };
    }
    default:
      return undefined;
  }
}

export const tieInWords = ({ kind, ended, from, to }: Tie): string => [kind ?? 'of no kind given', from && `from ${formatDate(from)}`, to && `to ${formatDate(to)}`, ended].filter(Boolean).join(', ');

/** Takes the least of what was added, again and again. */
class Heap {
  private readonly items: number[] = [];

  add(item: number): void {
    const { items } = this;
    let at = items.push(item) - 1;
    for (let up = (at - 1) >> 1; at > 0 && items[up]! > item; up = (at - 1) >> 1) {
      items[at] = items[up]!;
      at = up;
    }
    items[at] = item;
  }

  take(): number {
    const { items } = this;
    const least = items[0]!;
    const last = items.pop()!;
    if (items.length === 0) return least;
    let at = 0;
    for (let down = 1; down < items.length; down = 2 * at + 1) {
      if (down + 1 < items.length && items[down + 1]! < items[down]!) down++;
      if (items[down]! >= last) break;
      items[at] = items[down]!;
      at = down;
    }
    items[at] = last;
    return least;
  }
}

const compare = (a: number, b: number): number => (a < b ? -1 : a > b ? 1 : 0);

/** The events, each after all that are certainly earlier than it, and otherwise in the order of the file. One with no date stays with the event before it. */
export function inOrder(events: readonly Told[]): Told[] {
  const undated: Told[] = [];
  const dated: { told: Told[]; first: number; last: number }[] = [];
  for (const event of events) {
    if (event.date) dated.push({ told: [event], ...dateSpan(event.date) });
    else (dated.at(-1)?.told ?? undated).push(event);
  }
  const by = (key: 'first' | 'last') => dated.map((_, i) => i).sort((a, b) => compare(dated[a]![key], dated[b]![key]));
  const [byFirst, byLast] = [by('first'), by('last')];
  const placed = new Set<number>();
  const ready = new Heap();
  const out = [undated];
  let [first, last] = [0, 0];
  while (out.length <= dated.length) {
    while (placed.has(byLast[last]!)) last++;
    // Nothing that is still to be placed is certainly earlier than an event that could begin by then.
    const earliestEnd = dated[byLast[last]!]!.last;
    while (first < byFirst.length && dated[byFirst[first]!]!.first <= earliestEnd) ready.add(byFirst[first++]!);
    const next = ready.take();
    placed.add(next);
    out.push(dated[next]!.told);
  }
  return out.flat();
}

/** The events without those told of again with the same tag and date. What only the repeat says goes in the note of the first. */
function withoutRepeats(events: readonly Told[]): Told[] {
  const known = new Map<string, { kept: Told; notes: Set<string> }>();
  const keyFor = ({ event, date, secret }: Told) => JSON.stringify([event.tag, isNamedByType(event) && typeOf(event).toLowerCase(), formatDate(date!), secret]);
  const open = new Set(events.filter(({ date, secret }) => date && !secret).map((told) => keyFor(told)));
  return events.flatMap((told) => {
    if (!told.date) return [told];
    if (told.secret && open.has(keyFor({ ...told, secret: false }))) return [];
    const first = known.get(keyFor(told));
    if (!first) {
      const kept = { ...told };
      known.set(keyFor(told), { kept, notes: new Set(notesOf(told)) });
      return [kept];
    }
    const { kept, notes } = first;
    const type = typeOf(told.event);
    const ceremony = told.event.tag === 'MARR' && type !== '' && !sameText(type, typeOf(kept.event)) ? `Also recorded as married (${type}).` : '';
    for (const text of [ceremony, told.note]) {
      if (text === '' || notes.has(text)) continue;
      notes.add(text);
      kept.note += kept.note === '' ? text : ` ${text}`;
    }
    return [];
  });
}

const notesOf = ({ note }: Told): string[] => (note === '' ? [] : [note]);

/** What an ending makes of a tie that it ends. */
const overBy = ({ said, date, secret }: Told): Partial<Tie> => {
  const how = said.is === 'end' ? said.ended : undefined;
  return { ...((how ?? !date) && { ended: how ?? 'unknown' }), ...(date && { to: date }), ...(secret && { secret }) };
};

/**
 * A divorce or an annulment says more of how a tie ended than a separation does, and that more than an
 * ending of no kind. A death says least: a sky shows a tie that a death ended as current, so any parting comes before it.
 */
const weightOf = (how: TieEnd | undefined): number => (how === 'divorce' || how === 'annulment' ? 3 : how === 'separation' ? 2 : how === 'death' ? 0 : 1);

/** Gives a tie that has ended another ending, with no new start between: the weightier is how it ended, the later of equals, and the other is in its note. */
function endAgain(tie: Tie, told: Told): void {
  const over = overBy(told);
  const [now, then] = [weightOf(over.ended), weightOf(tie.ended)];
  const wins = now > then || (now === then && over.to !== undefined);
  const other = wins ? { ended: tie.ended, to: tie.to } : over;
  if (wins) {
    for (const key of ['ended', 'to'] as const) delete tie[key];
    Object.assign(tie, over);
  }
  if (told.secret) tie.secret = true;
  else tie.notes.push(`Also recorded as ended${other.ended && other.ended !== 'unknown' ? ` by ${other.ended}` : ''}${other.to ? ` ${dateInWords(other.to)}` : ''}.`, ...notesOf(told));
  tie.stray?.push(told);
}

/** The ties of a couple that the events of all their families tell of, read as one story. */
export function tiesOf(events: readonly Told[]): { ties: Tie[]; joined: Joined[] } {
  const ties: Tie[] = [];
  let open: { marriage?: Tie; engagement?: Tie; others: Tie[] } = { others: [] };
  /** The tie that the last ending closed, while nothing has begun since. */
  let closed: Tie | undefined;
  const joined = new Map<Tie, Partial<Record<'ceremonies' | 'engagements' | 'endings', Told[]>>>();
  const join = (why: 'ceremonies' | 'engagements' | 'endings', into: Tie, told: Told) => {
    const lists = joined.get(into) ?? joined.set(into, {}).get(into)!;
    (lists[why] ??= []).push(told);
  };
  /** Closes an engagement at the marriage it came to. */
  const wed = (change: Partial<Tie>) => {
    if (open.engagement) Object.assign(open.engagement, change);
    delete open.engagement;
  };

  const story = withoutRepeats(inOrder(events));
  for (const told of story) {
    const { said, date, secret } = told;
    if (said.is === 'end') {
      const over = overBy(told);
      const last = open.marriage ?? open.engagement ?? open.others.at(-1);
      if (!last && closed) {
        endAgain(closed, told);
        join('endings', closed, told);
        continue;
      }
      for (const tie of [open.marriage, open.engagement, ...open.others]) if (tie) Object.assign(tie, over);
      closed = last ?? { ...(said.ofMarriage && { kind: 'married' }), ...over, notes: secret ? [] : notesOf(told), stray: [told] };
      if (!last) ties.push(closed);
      else if (!secret) for (const note of notesOf(told)) last.notes.push(note);
      open = { others: [] };
      continue;
    }
    closed = undefined;
    const { marriage, engagement } = open;
    if (secret) {
      if (said.kind === 'married' && !marriage) wed({ ended: 'unknown', secret: true });
      continue;
    }
    const tie: Tie = { ...(said.kind && { kind: said.kind }), ...(date && { from: date }), notes: notesOf(told) };
    if (said.kind === 'married' && marriage) join('ceremonies', marriage, told);
    else if (said.kind === 'engaged' && (marriage ?? engagement)) join('engagements', (marriage ?? engagement)!, told);
    else {
      ties.push(tie);
      if (said.kind === 'married') {
        wed({ became: tie });
        open.marriage = tie;
      } else if (said.kind === 'engaged') open.engagement = tie;
      else open.others.push(tie);
    }
  }

  const out: Joined[] = [];
  for (const [into, { ceremonies = [], engagements = [], endings = [] }] of joined) {
    if (endings.length > 0) out.push({ why: 'endings', into, events: endings });
    if (ceremonies.length > 0) {
      out.push({ why: 'ceremonies', into, events: ceremonies });
      addCeremonies(into, ceremonies);
    }
    if (engagements.length === 0) continue;
    out.push({ why: 'engagements', into, events: engagements });
    for (const told of engagements) {
      if (told.date) into.notes.push(`${into.kind === 'engaged' ? 'Also recorded as engaged' : 'Engaged'} ${dateInWords(told.date)}.`);
      for (const note of notesOf(told)) into.notes.push(note);
    }
  }
  return { ties: endDoubtful(foldEngagements(ties, out), story, out), joined: out };
}

/** Takes further marriage events of a marriage that had not ended as other records or ceremonies of it. */
function addCeremonies(tie: Tie, others: readonly Told[]): void {
  for (const told of others) {
    const { event, date } = told;
    const first = tie.from === undefined;
    if (first && date) tie.from = date;
    const type = typeOf(event);
    const isNews = !first && date !== undefined && formatDate(date) !== formatDate(tie.from!);
    if (isNews || type !== '') tie.notes.push(`Also recorded as married${isNews ? ` ${dateInWords(date)}` : ''}${type === '' ? '' : ` (${type})`}.`);
    tie.notes.push(...notesOf(told));
  }
}

/** The ties, each engagement that came to a marriage ended at its date, or put in its note when the two would not have dates to tell them apart. */
function foldEngagements(ties: readonly Tie[], out: Joined[]): Tie[] {
  return ties.filter((tie) => {
    const { became, from } = tie;
    if (!became) return true;
    if (from && became.from && formatDate(from) !== formatDate(became.from)) {
      tie.to = became.from;
      return true;
    }
    if (from) became.notes.push(`Engaged ${dateInWords(from)}.`);
    for (const note of tie.notes) became.notes.push(note);
    out.push({ why: 'engagement', into: became, events: [], tie });
    return false;
  });
}

const lastDayOf = ({ date }: Told): number => (date ? dateSpan(date).last : Infinity);

const KIND_IN_WORDS: Record<TieKind | 'unsaid', string> = { married: 'married', engaged: 'engaged', partner: 'partners', unsaid: 'a couple' };

/** How an ending says that a tie ended, to set against another. */
const endOf = ({ said }: Told): TieEnd | undefined => (said.is === 'end' ? said.ended : undefined);

/** The one of these endings that says most of how a tie ended, the last of equals. */
const weightiest = (endings: readonly Told[]): Told => endings.reduce((most, other) => (weightOf(endOf(other)) > weightOf(endOf(most)) || (weightOf(endOf(other)) === weightOf(endOf(most)) && lastDayOf(other) >= lastDayOf(most)) ? other : most));

/**
 * The ties, of which a sky shows one as current only when it certainly began after the couple parted.
 * A tie that stands has to have begun after every ending that the couple has, and one that a death ended
 * after every ending but a death. Any other is told of again in the note of a tie of its kind that ended,
 * when it stood, or else has for its own the weightiest of the endings that it does not certainly follow.
 */
function endDoubtful(ties: readonly Tie[], events: readonly Told[], out: Joined[]): Tie[] {
  const endings = events.filter(({ said }) => said.is === 'end');
  if (endings.length === 0) return [...ties];
  const partings = endings.filter((ending) => endOf(ending) !== 'death');
  const isEnded = ({ ended, to }: Tie) => ended !== undefined || to !== undefined;
  const byKind = new Map(ties.filter((tie) => isEnded(tie) && !tie.stray).map((tie) => [tie.kind, tie]));
  const repeats = new Map<Tie, Tie>();
  const told = new Map<Tie, string[]>();
  const taken = new Set<Tie>();
  for (const tie of ties) {
    const byDeath = tie.ended === 'death';
    if (isEnded(tie) && !byDeath) continue;
    const doubts = (byDeath ? partings : endings).filter((ending) => !(tie.from && lastDayOf(ending) < dateSpan(tie.from).first));
    if (doubts.length === 0) continue;
    const words = tieInWords(tie);
    const first = byDeath ? undefined : byKind.get(tie.kind);
    if (first) {
      if (tie.from && !(first.from && formatDate(first.from) === formatDate(tie.from))) first.notes.push(`Also recorded as ${KIND_IN_WORDS[tie.kind ?? 'unsaid']} ${dateInWords(tie.from)}.`);
      for (const note of tie.notes) first.notes.push(note);
      repeats.set(tie, first);
      (told.get(first) ?? told.set(first, []).get(first)!).push(words);
      continue;
    }
    const ending = weightiest(doubts);
    if (byDeath) tie.notes.push(`Also recorded as ended by death${tie.to ? ` ${dateInWords(tie.to)}` : ''}.`);
    for (const key of ['ended', 'to'] as const) delete tie[key];
    Object.assign(tie, overBy(ending));
    if (!byDeath) byKind.set(tie.kind, tie);
    out.push({ why: 'ending', into: tie, events: [ending], ties: [words] });
    // The ending is this tie's now, and no longer a tie of its own.
    const stray = ties.find((other) => other !== tie && !taken.has(other) && other.stray?.includes(ending));
    if (!stray) continue;
    for (const note of stray.notes) tie.notes.push(note);
    taken.add(stray);
  }
  for (const one of out) one.into = repeats.get(one.into) ?? one.into;
  for (const tie of ties) if (tie.became) tie.became = repeats.get(tie.became) ?? tie.became;
  for (const [into, words] of told) out.push({ why: 'repeats', into, events: [], ties: words });
  return ties.filter((tie) => !repeats.has(tie) && !taken.has(tie));
}

const isOver = (tie: Tie): boolean => !tie.became && (tie.ended !== undefined || tie.to !== undefined);
const dated = (tie: Tie): boolean => tie.from !== undefined;

/** The most of these ties that can be written together: those with a `from` of their own, or one alone. A marriage is kept before any other. */
function apart(ties: readonly Tie[]): Tie[] {
  const [marriages, others] = [ties.filter(({ kind }) => kind === 'married'), ties.filter(({ kind }) => kind !== 'married')];
  if (!(marriages.length > 0 ? marriages : others).some(dated)) {
    const last = [...(marriages.length > 0 ? marriages : others)].reverse();
    const best = last.find(({ to, secret }) => to && !secret) ?? last.find(({ secret }) => !secret) ?? last[0];
    return best ? [best] : [];
  }
  const byFrom = new Map<string, Tie>();
  for (const tie of [...marriages, ...others]) {
    if (tie.from && !byFrom.has(formatDate(tie.from))) byFrom.set(formatDate(tie.from), tie);
  }
  return [...byFrom.values()];
}

/**
 * Those of a couple's ties that Kinlight can tell apart, and those that it cannot. `tiesOf` has
 * left none standing that did not certainly begin after every ending, so one that stands and has
 * a date on which it began is kept, and one that ended with no such date gives way to it. For a couple
 * with anything that the file marks as private, none that stands is kept unless every one that ended is.
 */
export function settle(ties: readonly Tie[], isPrivate = false): { kept: Tie[]; lost: Tie[] } {
  const saying = ties.filter((tie) => tie.kind ?? tie.ended ?? tie.from ?? tie.to);
  if (saying.length === 0) return { kept: ties.slice(0, 1), lost: [] };
  const over = saying.filter(isOver);
  const kept = new Set(apart(over));
  const taken = new Set([...kept].map(({ from }) => from && formatDate(from)));
  const others = apart(saying.filter((other) => !isOver(other)));
  if (over.length === 0) for (const tie of others) kept.add(tie);
  else if (isPrivate || over.some(({ secret }) => secret)) {
    if (kept.size === over.length && !taken.has(undefined)) for (const tie of others) if (tie.from && !taken.has(formatDate(tie.from))) kept.add(tie);
  } else {
    const dated = others.filter((tie) => tie.from && !taken.has(formatDate(tie.from)));
    // An engagement is written only with the marriage that it came to, so it does not put that marriage out.
    const certain = dated.filter(({ became }) => !became || (became.from && kept.has(became)) || dated.includes(became));
    if (certain.length > 0) for (const tie of kept) if (!tie.from) kept.delete(tie);
    for (const tie of certain) kept.add(tie);
  }
  for (const tie of kept) if (tie.became && !kept.has(tie.became)) kept.delete(tie);
  const told = new Set([...kept].map(tieInWords));
  return {
    kept: saying.filter((tie) => kept.has(tie) && !tie.secret),
    lost: saying.filter((tie) => !tie.secret && !kept.has(tie) && !told.has(tieInWords(tie))),
  };
}
