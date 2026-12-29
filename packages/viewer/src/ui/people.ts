import type { BundlePerson, CareKind, Sex } from '@kinlight/schema';
import { formatDate } from '../core/dates.js';
import type { Care, Family, Partner } from '../core/family.js';
import { inOrder, introduce, type Kinship } from '../core/kinship.js';
import { personName } from '../core/names.js';

export interface Chip {
  id: string;
  role: string;
  /** What the family says of a tie, or of how the care came about. */
  note?: string;
}

const bySex = (sex: Sex | undefined, f: string, m: string, x: string) => (sex === 'f' ? f : sex === 'm' ? m : x);

/** What someone's partner, or the other parent of their children, is to them. */
function tieRole({ kind, past, ties }: Partner, children: number): string {
  if (!ties.length) return children === 1 ? 'child with' : 'children with';
  if (kind === 'married') return past ? 'once married' : 'married';
  if (kind === 'engaged') return past ? 'once engaged to' : 'engaged to';
  return past ? 'former partner' : 'partner';
}

function tieChip(family: Family, id: string, mate: Partner): Chip {
  const role = tieRole(mate, family.children(id).filter((c) => family.parents(c).includes(mate.id)).length);
  const note = mate.ties.flatMap((tie) => tie.note ?? []).join(' ');
  return note ? { id: mate.id, role, note } : { id: mate.id, role };
}

/** The kind of care in plain words. */
const CARE_WORD: Record<CareKind, string> = { guardian: 'guardian', adoptive: 'adoptive', foster: 'foster', step: 'step' };

/** When the care lasted: "1902 to 1910", "from 1902", "until 1910", or nothing. */
export function careYears(care: Pick<Care, 'from' | 'to'>): string {
  const { from, to } = care;
  if (from && to) return `${formatDate(from)} to ${formatDate(to)}`;
  if (from) return `from ${formatDate(from)}`;
  return to ? `until ${formatDate(to)}` : '';
}

function careChip(care: Care, heading: string): Chip {
  const role = [heading, care.kind && CARE_WORD[care.kind], careYears(care)].filter(Boolean).join(' · ');
  return care.note ? { id: care.id, role, note: care.note } : { id: care.id, role };
}

/**
 * The people offered under View as while visiting a constellation: its members, and whoever
 * is already chosen, who stays on offer wherever they belong. Nobody marked `viewAs: false`.
 */
export function lookers<T extends { id: string; viewAs?: false }>(people: readonly T[], members: Iterable<string>, you: string | null): T[] {
  const here = new Set(members);
  return people.filter((p) => p.viewAs !== false && (here.has(p.id) || p.id === you));
}

/** `id` when it names someone in the family who may be offered under View as, otherwise null. */
export function viewable(family: Family, id: string | null | undefined): string | null {
  return id && family.has(id) && family.get(id)!.viewAs !== false ? id : null;
}

/** One name in the View as list. */
export interface Looker {
  id: string;
  label: string;
}

/**
 * The View as list in the order it is shown. The living go by their name for a crowded list
 * and the rest by their full one. Among the living, the anchor's own family comes first: the anchor's blood relatives and
 * whoever is partnered with one. The living tied to the family some other way, such as a
 * step-parent's children and their households, follow. Each run is in order of the name shown. With no anchor the living are in one run.
 */
export function lookerLists(
  family: Family,
  members: Iterable<string>,
  you: string | null,
  anchor: string | null,
): { living: Looker[]; others: Looker[] } {
  const offered = lookers(family.people, members, you).filter((p) => !p.placeholder);
  const near = new Set<string>();
  if (anchor && family.has(anchor)) {
    for (const ancestor of family.ancestors(anchor)) for (const id of family.descendants(ancestor)) near.add(id);
    for (const id of [...near]) for (const mate of family.partners(id)) near.add(mate.id);
  }
  const byLabel = (a: Looker, b: Looker) => a.label.localeCompare(b.label);
  const looker = (p: BundlePerson): Looker => ({ id: p.id, label: personName(p, p.living ? 'crowded' : 'full') });
  const living = offered.filter((p) => p.living).map(looker);
  const others = offered.filter((p) => !p.living).map(looker);
  const far = (p: Looker) => (near.size && !near.has(p.id) ? 1 : 0);
  return { living: living.sort((a, b) => far(a) - far(b) || byLabel(a, b)), others: others.sort(byLabel) };
}

/** The people to walk to from someone, with how each is related to them. */
export function kinChips(
  family: Family,
  id: string,
): { parents: Chip[]; carers: Chip[]; partners: Chip[]; siblings: Chip[]; children: Chip[]; raised: Chip[] } {
  const sexOf = (other: string) => family.get(other)?.sex;
  return {
    parents: family.parents(id).map((p) => ({ id: p, role: bySex(sexOf(p), 'mother', 'father', 'parent') })),
    carers: family.carers(id).map((c) => careChip(c, 'raised by')),
    partners: inOrder(family, family.partners(id))
      .filter((m) => !family.get(m.id)?.placeholder)
      .map((m) => tieChip(family, id, m)),
    siblings: family.siblings(id).map((s) => ({
      id: s.id,
      role: (s.half ? 'half-' : '') + bySex(sexOf(s.id), 'sister', 'brother', 'sibling'),
    })),
    children: family.children(id).map((c) => ({ id: c, role: bySex(sexOf(c), 'daughter', 'son', 'child') })),
    raised: family.raised(id).map((c) => careChip(c, 'raised')),
  };
}

/** How someone is related to the chosen "you", or failing that who they are the child or partner of. */
export function relationLine(family: Family, kinship: Kinship, you: string | null, person: BundlePerson): string {
  if (you) {
    const words = kinship.describe(you, person.id);
    if (words) return words;
  }
  return introduce(family, person);
}

export type Direction = 'up' | 'down' | 'left' | 'right';

/** The next person when walking the tree with the arrow keys. Up and down reach carers and those raised when there are no parents or children. */
export function walk(family: Family, id: string, direction: Direction): string | null {
  if (direction === 'up') return family.parents(id)[0] ?? family.carers(id)[0]?.id ?? null;
  if (direction === 'down') return family.children(id)[0] ?? family.raised(id)[0]?.id ?? null;
  const step = direction === 'right' ? 1 : -1;
  const siblings = family.siblings(id).map((s) => s.id);
  const row = siblings.length ? [...siblings, id].sort(family.siblingOrder) : [id, ...family.partners(id).map((m) => m.id)];
  if (row.length < 2) return null;
  const at = row.indexOf(id);
  return row[(at + step + row.length) % row.length]!;
}
