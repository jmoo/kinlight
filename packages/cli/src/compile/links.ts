import { TieEnd, showsAtLeast, stricter, type BundleTie, type PublishLevel, type TieKind } from '@kinlight/schema';
import type { Tie } from './validate.js';

export type Levels = ReadonlyMap<string, PublishLevel>;

/** How much of a link between two people is published: what the one published less allows. */
export const between = (levels: Levels, a: string, b: string): PublishLevel => stricter(levels.get(a)!, levels.get(b)!);

/** A tie as published, or null. One with a `to` whose dates are withheld says that it ended, so that it is not taken for a current one. */
export function publishTie({ a, b, kind, ended, from, to, note }: Tie, levels: Levels): BundleTie | null {
  const level = between(levels, a, b);
  if (showsAtLeast(level, 'full')) return { a, b, kind, ended, from, to, note };
  const end = ended ?? (to && 'unknown');
  if (showsAtLeast(level, 'tree')) return { a, b, kind, ended: end };
  return end === undefined || end === 'death' ? { a, b, kind } : null;
}

const KIND_ORDER: readonly (TieKind | undefined)[] = [undefined, 'partner', 'engaged', 'married'];
const END_ORDER: readonly (TieEnd | undefined)[] = [undefined, ...TieEnd.options];

/** Every published tie, in the order given, but a couple's whose dates are withheld take an order that only what is published decides. */
export function publishTies(ties: readonly Tie[], levels: Levels): BundleTie[] {
  const withheld = new Map<string, BundleTie[]>();
  const out = ties.flatMap((tie) => {
    const published = publishTie(tie, levels);
    if (!published) return [];
    if (between(levels, tie.a, tie.b) === 'full') return [() => published];
    const key = `${tie.a} ${tie.b}`;
    const list = withheld.get(key) ?? withheld.set(key, []).get(key)!;
    list.push(published);
    return [() => list.shift()!];
  });
  for (const list of withheld.values()) list.sort((x, y) => KIND_ORDER.indexOf(x.kind) - KIND_ORDER.indexOf(y.kind) || END_ORDER.indexOf(x.ended) - END_ORDER.indexOf(y.ended));
  return out.map((next) => next());
}
