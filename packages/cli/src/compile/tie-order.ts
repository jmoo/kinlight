import { dateSpan, showsAtLeast } from '@kinlight/schema';
import type { Diagnostics } from './diagnostics.js';
import { between, type Levels } from './links.js';
import type { FamilySource } from './read.js';
import type { Tie } from './validate.js';

/** One tie coming before another, as `person`'s file has them. */
interface Before {
  tie: Tie;
  person: string;
}

const isDated = (tie: Tie) => (tie.from ?? tie.to) !== undefined;
const byDate = (x: Tie, y: Tie) => {
  const [a, b] = [x, y].map((tie) => dateSpan((tie.from ?? tie.to)!).first) as [number, number];
  return a < b ? -1 : a > b ? 1 : 0;
};
const listedAt = (tie: Tie, person: string) => tie.listed.find((entry) => entry.person === person)?.index;

/**
 * The orders one person's ties must keep: those they list, in their file's order with the dated ones sorted among the
 * places dated ones hold, and each dated one after every one whose date is earlier. Two with the same first day are
 * held to no order by their dates.
 */
function chainsOf(person: string, own: readonly Tie[]): Tie[][] {
  const listed = own.filter((tie) => listedAt(tie, person) !== undefined).sort((x, y) => listedAt(x, person)! - listedAt(y, person)!);
  const byTheirDates = listed.filter(isDated).sort(byDate);
  const days: Tie[][] = [];
  for (const tie of own.filter(isDated).sort(byDate)) {
    if (days.length > 0 && byDate(days.at(-1)![0]!, tie) === 0) days.at(-1)!.push(tie);
    else days.push([tie]);
  }
  const earlierFirst = days.slice(1).flatMap((later, i) => days[i]!.flatMap((x) => later.map((y) => [x, y])));
  return [listed.map((tie) => (isDated(tie) ? byTheirDates.shift()! : tie)), ...earlierFirst];
}

/** From `start`, back through what comes before it until a tie repeats: the loop so found, given that every tie left has one left before it. */
function loopFrom(start: Tie, left: ReadonlySet<Tie>, before: ReadonlyMap<Tie, readonly Before[]>): Before[] {
  const trail: Before[] = [];
  const seen = new Map<Tie, number>();
  for (let tie = start; ; tie = trail.at(-1)!.tie) {
    if (seen.has(tie)) return trail.slice(seen.get(tie));
    seen.set(tie, trail.length);
    trail.push(before.get(tie)!.find((b) => left.has(b.tie))!);
  }
}

/**
 * The ties, with those whose dates are published put so that each person's own come in the order of
 * their file and the dated ones by date. The rest stay at the places given, so where they stand says
 * nothing of when they were. Warns where the files ask for orders that no one list can keep.
 */
export function orderTies(ties: readonly Tie[], source: FamilySource, levels: Levels, diagnostics: Diagnostics): Tie[] {
  const isFull = (tie: Tie) => showsAtLeast(between(levels, tie.a, tie.b), 'full');
  const full = ties.filter(isFull);
  const owns = new Map<string, Tie[]>();
  for (const tie of full) for (const id of [tie.a, tie.b]) owns.set(id, [...(owns.get(id) ?? []), tie]);

  const before = new Map(full.map((tie) => [tie, [] as Before[]]));
  const after = new Map(full.map((tie) => [tie, [] as Tie[]]));
  for (const [person, own] of owns) {
    for (const chain of chainsOf(person, own)) {
      chain.slice(1).forEach((tie, i) => {
        before.get(tie)!.push({ tie: chain[i]!, person });
        after.get(chain[i]!)!.push(tie);
      });
    }
  }
  const waitsFor = new Map(full.map((tie) => [tie, before.get(tie)!.length]));

  const left = new Set(full);
  const out: Tie[] = [];
  while (left.size > 0) {
    let next = [...left].find((tie) => waitsFor.get(tie) === 0);
    if (!next) {
      const loop = loopFrom([...left][0]!, left, before);
      warnOfLoop(loop, source, diagnostics);
      next = full.find((tie) => loop.some((b) => b.tie === tie))!;
    }
    left.delete(next);
    for (const tie of after.get(next)!) waitsFor.set(tie, waitsFor.get(tie)! - 1);
    out.push(next);
  }
  return ties.map((tie) => (isFull(tie) ? out.shift()! : tie));
}

function warnOfLoop(loop: readonly Before[], source: FamilySource, diagnostics: Diagnostics): void {
  const inLoop = [...new Set(loop.map((b) => b.person))].sort().map((id) => source.people.get(id)!);
  const lists = inLoop.filter((person) => person.data.partners !== undefined);
  const [first, ...others] = lists.length > 1 ? lists : inLoop;
  const advice = loop.every((b) => b.tie.from) ? '' : ', or give each tie its `from`';
  diagnostics.warn(
    first!.file,
    first!.yaml.lineOf(['partners']),
    `the order of \`partners\` here does not agree with the order in ${others.map((p) => p.file).join(' and ')}, so one of these people is shown with their partners in another order than their file or the dates of the ties give. Correct the order in one of the files${advice}.`,
  );
}
