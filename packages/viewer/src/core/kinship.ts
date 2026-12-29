import type { BundlePerson, CareKind, Sex, TieKind } from '@kinlight/schema';
import type { Care, Family, Partner } from './family.js';

/** How two people meet in their common ancestry: `up` generations from the first, `down` from the second. */
export interface BloodLink {
  up: number;
  down: number;
  half: boolean;
  /** The closest common ancestors. */
  via: string[];
}

type Words = { f: string; m: string; x: string };
const word = (w: Words, sex: Sex | undefined) => (sex === 'f' ? w.f : sex === 'm' ? w.m : w.x);

const PARENT = { f: 'mother', m: 'father', x: 'parent' };
const CHILD = { f: 'daughter', m: 'son', x: 'child' };
const SIBLING = { f: 'sister', m: 'brother', x: 'sibling' };
const GRANDPARENT = { f: 'grandmother', m: 'grandfather', x: 'grandparent' };
const GRANDCHILD = { f: 'granddaughter', m: 'grandson', x: 'grandchild' };
const AUNT = { f: 'aunt', m: 'uncle', x: '' };
const NIECE = { f: 'niece', m: 'nephew', x: '' };
const DEGREES = ['', 'first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth'];

export function ordinal(n: number): string {
  const tens = n % 100;
  const suffix = tens >= 11 && tens <= 13 ? 'th' : n % 10 === 1 ? 'st' : n % 10 === 2 ? 'nd' : n % 10 === 3 ? 'rd' : 'th';
  return `${n}${suffix}`;
}

/** `great-` repeated up to twice, then counted: great-great-grandmother, 3rd great-grandmother. */
export function greats(n: number, base: string): string {
  if (n <= 0) return base;
  if (n <= 2) return 'great-'.repeat(n) + base;
  return `${ordinal(n)} great-${base}`;
}

function removed(n: number): string {
  if (n === 0) return '';
  if (n === 1) return ' once removed';
  if (n === 2) return ' twice removed';
  return ` ${n} times removed`;
}

/**
 * A blood relationship as a phrase owned by someone: with owner "your", "your great-aunt"
 * or, with no sex known, "sibling of your grandparent".
 */
export function bloodPhrase(link: Pick<BloodLink, 'up' | 'down' | 'half'>, sex: Sex | undefined, owner: string): string {
  const { up, down } = link;
  const half = link.half ? 'half-' : '';
  const known = sex === 'f' || sex === 'm';
  if (down === 0) {
    if (up === 1) return `${owner} ${word(PARENT, sex)}`;
    return `${owner} ${greats(up - 2, word(GRANDPARENT, sex))}`;
  }
  if (up === 0) {
    if (down === 1) return `${owner} ${word(CHILD, sex)}`;
    return `${owner} ${greats(down - 2, word(GRANDCHILD, sex))}`;
  }
  if (up === 1 && down === 1) return `${owner} ${half}${word(SIBLING, sex)}`;
  if (down === 1) {
    if (known) return `${owner} ${half}${greats(up - 2, word(AUNT, sex))}`;
    const elder = up === 2 ? 'parent' : greats(up - 3, 'grandparent');
    return `${half}sibling of ${owner} ${elder}`;
  }
  if (up === 1) {
    if (known) return `${owner} ${half}${greats(down - 2, word(NIECE, sex))}`;
    const younger = down === 2 ? 'child' : greats(down - 3, 'grandchild');
    return `${younger} of ${owner} ${half}sibling`;
  }
  const degree = Math.min(up, down) - 1;
  const name = DEGREES[degree] ?? ordinal(degree);
  return `${owner} ${link.half ? 'half ' : ''}${name} cousin${removed(Math.abs(up - down))}`;
}

/** The spouse of your parent, sibling or child, keyed by `up,down` from you to that relative. */
const IN_LAW_OF_MINE: Record<string, Words> = {
  '1,0': { f: 'stepmother', m: 'stepfather', x: 'step-parent' },
  '1,1': { f: 'sister-in-law', m: 'brother-in-law', x: 'sibling-in-law' },
  '0,1': { f: 'daughter-in-law', m: 'son-in-law', x: 'child-in-law' },
};

/** The parent, sibling or child of your spouse, keyed by `up,down` from your spouse. */
const IN_LAW_OF_SPOUSE: Record<string, Words> = {
  '1,0': { f: 'mother-in-law', m: 'father-in-law', x: 'parent-in-law' },
  '1,1': { f: 'sister-in-law', m: 'brother-in-law', x: 'sibling-in-law' },
  '0,1': { f: 'stepdaughter', m: 'stepson', x: 'stepchild' },
};

/** What a carer is called by the person they raised. A guardian is never called a parent. */
const CARER: Record<CareKind, Words> = {
  guardian: { f: 'guardian', m: 'guardian', x: 'guardian' },
  adoptive: { f: 'adoptive mother', m: 'adoptive father', x: 'adoptive parent' },
  foster: { f: 'foster mother', m: 'foster father', x: 'foster parent' },
  step: { f: 'stepmother', m: 'stepfather', x: 'step-parent' },
};

/** What a person raised is called by their carer. */
const WARD: Record<CareKind, Words> = {
  guardian: { f: 'ward', m: 'ward', x: 'ward' },
  adoptive: { f: 'adopted daughter', m: 'adopted son', x: 'adopted child' },
  foster: { f: 'foster daughter', m: 'foster son', x: 'foster child' },
  step: { f: 'stepdaughter', m: 'stepson', x: 'stepchild' },
};

/** A relationship in words, with the number of links it crosses, so two can be compared. */
interface Named {
  words: string;
  /** For someone you have a tie with who is also your blood relative, the relationship to put after `words`: " and first cousin". */
  also?: string;
  steps: number;
}

/** Whether a phrase from `bloodPhrase` begins with a noun rather than "your". */
const needsArticle = (phrase: string, owner: string) => !phrase.startsWith(owner + ' ');

/** What someone is called by the person they have a tie with. */
function spouseWord({ kind, past }: Pick<Partner, 'kind' | 'past'>, sex: Sex | undefined): string {
  return `${past ? 'former ' : ''}${kind === 'married' ? word(SPOUSE, sex) : kind === 'engaged' ? word(FIANCE, sex) : 'partner'}`;
}

const SPOUSE = { f: 'wife', m: 'husband', x: 'spouse' };
const FIANCE = { f: 'fiancée', m: 'fiancé', x: 'intended' };

/** The one of `children` a parent is named by, or all of them: "your son", "your children". */
const childrenOf = (family: Family, children: readonly string[]) => (children.length === 1 ? word(CHILD, family.get(children[0]!)?.sex) : 'children');

export class Kinship {
  private readonly depths = new Map<string, Map<string, number>>();

  constructor(private readonly family: Family) {}

  private ancestry(id: string): Map<string, number> {
    let d = this.depths.get(id);
    if (!d) {
      d = this.family.ancestorDepths(id);
      this.depths.set(id, d);
    }
    return d;
  }

  /** The closest blood link from `you` to `other`, or null when they share no ancestor in the bundle. */
  blood(you: string, other: string): BloodLink | null {
    if (you === other) return null;
    const mine = this.ancestry(you);
    const theirs = this.ancestry(other);
    let best: BloodLink | null = null;
    for (const [anc, up] of mine) {
      const down = theirs.get(anc);
      if (down === undefined) continue;
      if (
        !best ||
        up + down < best.up + best.down ||
        (up + down === best.up + best.down && Math.max(up, down) < Math.max(best.up, best.down)) ||
        (up + down === best.up + best.down && Math.max(up, down) === Math.max(best.up, best.down) && up < best.up)
      ) {
        best = { up, down, half: false, via: [anc] };
      } else if (up === best.up && down === best.down) {
        best.via.push(anc);
      }
    }
    if (!best) return null;
    best.half = best.up > 0 && best.down > 0 && best.via.length === 1 && this.throughOneParent(you, other, best);
    return best;
  }

  /**
   * With a single closest ancestor, the two lines leave it through different children.
   * The relationship is half when both of those children have their other parent known
   * and the two other parents differ. Unknown parents are not taken as different.
   */
  private throughOneParent(you: string, other: string, link: BloodLink): boolean {
    const anc = link.via[0]!;
    const childToward = (from: string, steps: number) =>
      this.family.children(anc).find((c) => this.ancestry(from).get(c) === steps - 1);
    const a = childToward(you, link.up);
    const b = childToward(other, link.down);
    if (!a || !b || a === b) return false;
    return this.family.halfSiblings(a, b);
  }

  /**
   * How `other` is related to `you`, in words: "your great-grandmother", "wife of your
   * great-uncle", "your sister-in-law", "your great-uncle, who raised you", "your guardian",
   * "raised with your father". Someone you have a tie with is named by it first: "your husband
   * and first cousin". Two people who only share a child are never called a couple:
   * "mother of your son", "mother of your nephew", "your son’s grandfather". Where the kind of care is not said, "raised you", "raised by you".
   * Null when the bundle shows no relation.
   */
  describe(you: string, other: string): string | null {
    const f = this.family;
    const target = f.get(other);
    if (!target || !f.has(you)) return null;
    if (you === other) return 'that’s you';

    const kin = this.kin(you, other);
    const raisedYou = f.carers(you).find((c) => c.id === other);
    const youRaised = f.raised(you).find((c) => c.id === other);
    if (kin) return `${kin.words}${kin.also ?? ''}${raisedYou ? ', who raised you' : youRaised ? ', whom you raised' : ''}`;
    if (raisedYou) return raisedYou.kind ? `your ${word(CARER[raisedYou.kind], target.sex)}` : 'raised you';
    if (youRaised) return youRaised.kind ? `your ${word(WARD[youRaised.kind], target.sex)}` : 'raised by you';
    return this.throughCare(you, other);
  }

  /**
   * Which of the four grandparents' lines a blood relation comes down: "through your
   * father’s paternal line", "through your mother’s maternal line" and so on. Null for
   * nearer kin, for kin by marriage, when more than one line leads there, and when `describe`
   * does not name the blood relationship.
   */
  through(you: string, other: string): string | null {
    const link = this.blood(you, other);
    if (!link || link.up < 2) return null;
    if (this.family.partner(you, other)?.ties.length && !this.kin(you, other)?.also) return null;
    const step = (from: string, left: number): string | null => {
      const ways = this.family.parents(from).filter((p) => link.via.some((a) => this.ancestry(p).get(a) === left - 1));
      return ways.length === 1 ? ways[0]! : null;
    };
    const first = step(you, link.up);
    const firstSex = first ? this.family.get(first)?.sex : undefined;
    if (!first || (firstSex !== 'f' && firstSex !== 'm')) return null;
    const second = step(first, link.up - 1);
    const secondSex = second ? this.family.get(second)?.sex : undefined;
    if (secondSex !== 'f' && secondSex !== 'm') return null;
    return `through your ${word(PARENT, firstSex)}’s ${secondSex === 'f' ? 'maternal' : 'paternal'} line`;
  }

  /** Blood and marriage only, as close as the bundle shows. */
  private kin(you: string, other: string): Named | null {
    const f = this.family;
    const target = f.get(other)!;

    const link = this.blood(you, other);
    const phrase = link && bloodPhrase(link, target.sex, 'your');
    const direct = f.partner(you, other);
    if (direct?.ties.length) {
      const also = phrase && !needsArticle(phrase, 'your') && (direct.past ? `, also ${phrase}` : phrase.replace(/^your/, ' and'));
      return { words: `your ${spouseWord(direct, target.sex)}`, ...(also && { also }), steps: 1 };
    }
    if (link && phrase) return { words: phrase, steps: length(link) };
    if (direct) {
      const shared = f.children(you).filter((c) => f.parents(c).includes(other));
      return { words: `${word(PARENT, target.sex)} of your ${childrenOf(f, shared)}`, steps: 2 };
    }

    const together = (mate: Partner) => mate.ties.length > 0 && !mate.past;
    const theirs = closest(f.partners(other).filter(together), (mate) => this.blood(you, mate.id));
    const mine = closest(f.partners(you).filter(together), (mate) => this.blood(mate.id, other));
    if (theirs && (!mine || length(theirs.link) <= length(mine.link))) {
      const { link: rel, by: mate } = theirs;
      const steps = length(rel) + 1;
      const special = mate.kind === 'married' ? IN_LAW_OF_MINE[`${rel.up},${rel.down}`] : undefined;
      if (special) return { words: `your ${word(special, target.sex)}`, steps };
      return { words: `${spouseWord(mate, target.sex)} of ${owned(bloodPhrase(rel, f.get(mate.id)?.sex, 'your'))}`, steps };
    }
    if (mine) {
      const { link: rel, by: mate } = mine;
      const steps = length(rel) + 1;
      const special = mate.kind === 'married' ? IN_LAW_OF_SPOUSE[`${rel.up},${rel.down}`] : undefined;
      if (special) return { words: `your ${word(special, target.sex)}`, steps };
      return { words: bloodPhrase(rel, target.sex, `your ${spouseWord(mate, f.get(mate.id)?.sex)}’s`), steps };
    }

    const viaTheirs = closest(f.children(other).map((id) => ({ id })), (child) => this.blood(you, child.id));
    const viaMine = closest(f.children(you).map((id) => ({ id })), (child) => this.blood(child.id, other));
    if (viaTheirs && (!viaMine || length(viaTheirs.link) <= length(viaMine.link))) {
      const phrase = bloodPhrase(viaTheirs.link, f.get(viaTheirs.by.id)?.sex, 'your');
      return { words: `${word(PARENT, target.sex)} of ${owned(phrase)}`, steps: length(viaTheirs.link) + 1 };
    }
    if (viaMine) {
      const child = word(CHILD, f.get(viaMine.by.id)?.sex);
      return { words: bloodPhrase(viaMine.link, target.sex, `your ${child}’s`), steps: length(viaMine.link) + 1 };
    }

    for (const parent of f.parents(you)) {
      for (const step of f.partners(parent)) {
        if (!together(step) || f.parents(you).includes(step.id) || !f.children(step.id).includes(other)) continue;
        if (step.kind === 'married') return { words: `your ${word({ f: 'stepsister', m: 'stepbrother', x: 'step-sibling' }, target.sex)}`, steps: 3 };
        const whose = `your ${word(PARENT, f.get(parent)?.sex)}’s ${spouseWord(step, f.get(step.id)?.sex)}`;
        return { words: `${word(CHILD, target.sex)} of ${whose}`, steps: 3 };
      }
    }
    return null;
  }

  /**
   * One care link beyond someone `you` is kin to, named from that nearer person: "guardian
   * of your grandmother", "ward of your great-uncle", "raised with your father". Someone who
   * shared a carer with you is "raised with you".
   */
  private throughCare(you: string, other: string): string | null {
    const f = this.family;
    const sex = f.get(other)!.sex;
    let best: Named | null = null;
    const consider = (near: string, role: string) => {
      const kin = near === you ? { words: 'you', steps: 0 } : this.kin(you, near);
      if (!kin || (best && best.steps <= kin.steps)) return;
      best = { words: `${role} ${needsArticle(kin.words, 'your') && near !== you ? 'a ' : ''}${kin.words}`, steps: kin.steps };
    };
    for (const c of f.carers(other)) if (c.id !== you) consider(c.id, c.kind ? `${word(WARD[c.kind], sex)} of` : 'raised by');
    for (const c of f.raised(other)) if (c.id !== you) consider(c.id, c.kind ? `${word(CARER[c.kind], sex)} of` : 'raised');
    for (const near of this.raisedWith(other)) consider(near, 'raised with');
    return (best as Named | null)?.words ?? null;
  }

  /** People brought up by one of the same carers, in sibling order. */
  private raisedWith(id: string): string[] {
    const f = this.family;
    const out = new Set<string>();
    for (const carer of f.carers(id)) for (const c of f.raised(carer.id)) if (c.id !== id) out.add(c.id);
    return [...out].sort(f.siblingOrder);
  }

  /** The people on the blood line between two people, both included, or null when they are not kin by blood. */
  path(you: string, other: string): Set<string> | null {
    const link = this.blood(you, other);
    if (!link) return null;
    const out = new Set<string>();
    const mine = this.ancestry(you);
    const theirs = this.ancestry(other);
    for (const anc of link.via) {
      const below = this.family.descendants(anc);
      for (const id of mine.keys()) if (below.has(id)) out.add(id);
      for (const id of theirs.keys()) if (below.has(id)) out.add(id);
    }
    return out;
  }
}

const length = (link: BloodLink) => link.up + link.down;

/** A phrase from `bloodPhrase` as it stands after "of": "your niece", "a child of your sibling". */
const owned = (phrase: string) => (needsArticle(phrase, 'your') ? `a ${phrase}` : phrase);

/** The shortest blood link `measure` finds through any of `people`, the first of equals, with whom it is through. */
function closest<T>(people: readonly T[], measure: (through: T) => BloodLink | null): { link: BloodLink; by: T } | null {
  let best: { link: BloodLink; by: T } | null = null;
  for (const by of people) {
    const link = measure(by);
    if (link && (!best || length(link) < length(best.link))) best = { link, by };
  }
  return best;
}

const tiedTo = (kind: TieKind | undefined) => (kind === 'married' ? 'married' : kind === 'engaged' ? 'engaged to' : 'partner of');

/** Partners in the order the bundle lists their main ties. Whoever only shares a child comes last. */
export function inOrder(family: Family, mates: readonly Partner[]): Partner[] {
  const place = ({ main }: Partner) => (main ? family.data.ties.indexOf(main) : family.data.ties.length);
  return [...mates].sort((a, b) => place(a) - place(b));
}

/** A line for someone with no stated relation to the chosen person: "daughter of Ada & Tom Hale". */
export function introduce(family: Family, person: BundlePerson): string {
  if (person.placeholder) return 'a place held open';
  const parents = family.parents(person.id).filter((id) => !family.get(id)?.placeholder);
  if (parents.length) return `${word(CHILD, person.sex)} of ${parents.map((id) => family.shortName(id)).join(' & ')}`;
  const mates = family.partners(person.id).filter((m) => m.ties.length && !m.past && !family.get(m.id)?.placeholder);
  if (mates.length) {
    return inOrder(family, mates)
      .map((m, i, all) => (i && all[i - 1]!.kind === m.kind ? '' : `${tiedTo(m.kind)} `) + family.shortName(m.id))
      .join(', then ');
  }
  const child = family.children(person.id)[0];
  if (child) return `${word(PARENT, person.sex)} of ${family.shortName(child)}`;
  const names = (cares: readonly Care[]) => cares.map((c) => family.shortName(c.id)).join(' & ');
  const carers = family.carers(person.id);
  if (carers.length) return `raised by ${names(carers)}`;
  const raised = family.raised(person.id);
  return raised.length ? `raised ${names(raised)}` : '';
}
