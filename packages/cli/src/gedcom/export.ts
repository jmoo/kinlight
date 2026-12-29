import type { BundleCarer, BundlePerson, BundleTie, FuzzyDate } from '@kinlight/schema';
import { parseInline, plainText } from '../compile/inline.js';
import type { FamilyModel } from '../compile/index.js';
import { VERSION } from '../version.js';
import { writeDate } from './dates.js';
import { oneLineOf } from './text.js';
import { CARER_RELA, END_TYPE, HOME_TYPE, PLACEHOLDER_TYPE, PLACE_TYPE, TIE_TYPE } from './words.js';
import { GedcomWriter } from './write.js';

/** How the header of every file that export writes begins. */
export const EXPORT_START = '0 HEAD\n1 SOUR KINLIGHT\n';

interface Family {
  xref: string;
  husband?: string;
  wife?: string;
  children: string[];
  ties: BundleTie[];
}

/** The family a child was adopted into or fostered in. */
interface Care {
  family: Family;
  kind: 'adoptive' | 'foster';
  carer: BundleCarer;
}

const NAME_MOST = 120;
const PLACE_MOST = 120;

/** How long someone was cared for, and what is noted of it. */
function careNote({ from, to, note }: BundleCarer): string {
  const years = [from && `from ${dateWords(from)}`, to && `until ${dateWords(to)}`].filter(Boolean).join(' ');
  const text = oneLineOf(note ?? '');
  return [years && `${years[0]!.toUpperCase()}${years.slice(1)}.`, text].filter(Boolean).join(' ');
}

const dateWords = (date: FuzzyDate): string => writeDate(date).replace(/^ABT /, 'about ').replace(/^BEF /, 'before ').replace(/^AFT /, 'after ').replace(/^BET (.*) AND /, 'between $1 and ');

const coupleKey = (a: string, b: string): string => [a, b].sort().join(' ');

class Exporter {
  private readonly out = new GedcomWriter();
  private readonly xrefs = new Map<string, string>();
  private readonly people: readonly BundlePerson[];
  private readonly byId: ReadonlyMap<string, BundlePerson>;
  private readonly families: Family[] = [];
  /** Husband and wife, or the one there is, to the families of those two. */
  private readonly byParents = new Map<string, Family[]>();
  /** Those who have a tie or a child in common, by `coupleKey`. */
  private readonly couples = new Set<string>();
  private readonly births = new Map<string, Family>();
  private readonly cares = new Map<string, Care[]>();
  private readonly spouseIn = new Map<string, Family[]>();
  private readonly sources = new Map<string, { xref: string; title: string; url?: string }>();

  constructor(
    private readonly model: FamilyModel,
    /** The ids of people whose record is marked as private. */
    private readonly marked: ReadonlySet<string>,
  ) {
    this.people = model.data.people;
    this.byId = new Map(this.people.map((person) => [person.id, person]));
  }

  run(): { text: string; families: number; sources: number; cut: number } {
    this.people.forEach(({ id }, i) => this.xrefs.set(id, `@I${i + 1}@`));
    this.findFamilies();
    const { out } = this;
    out.line(0, 'HEAD');
    out.line(1, 'SOUR', 'KINLIGHT');
    out.line(2, 'VERS', VERSION);
    out.line(2, 'NAME', 'Kinlight');
    out.line(1, 'SUBM', '@U1@');
    out.line(1, 'GEDC');
    out.line(2, 'VERS', '5.5.1');
    out.line(2, 'FORM', 'LINEAGE-LINKED');
    out.line(1, 'CHAR', 'UTF-8');
    out.record('@U1@', 'SUBM');
    out.short(1, 'NAME', this.model.source.family.title, 60);
    for (const person of this.people) this.person(person);
    for (const family of this.families) this.family(family);
    for (const { xref, title, url } of this.sources.values()) {
      out.record(xref, 'SOUR');
      out.long(1, 'TITL', title);
      if (url !== undefined) out.long(1, 'PUBL', url);
    }
    out.line(0, 'TRLR');
    return { text: out.text(), families: this.families.length, sources: this.sources.size, cut: out.cut };
  }

  /** The family of a husband and a wife, either of whom may be missing. */
  private familyOf(husband: string | undefined, wife: string | undefined, fits: (family: Family) => boolean = () => true, eitherWay = false): Family {
    const key = (a?: string, b?: string) => `${a ?? ''} ${b ?? ''}`;
    const known = [...(this.byParents.get(key(husband, wife)) ?? []), ...(eitherWay ? (this.byParents.get(key(wife, husband)) ?? []) : [])].find(fits);
    if (known) return known;
    const family: Family = { xref: `@F${this.families.length + 1}@`, ...(husband !== undefined && { husband }), ...(wife !== undefined && { wife }), children: [], ties: [] };
    this.families.push(family);
    (this.byParents.get(key(husband, wife)) ?? this.byParents.set(key(husband, wife), []).get(key(husband, wife))!).push(family);
    for (const id of [husband, wife]) if (id !== undefined) (this.spouseIn.get(id) ?? this.spouseIn.set(id, []).get(id)!).push(family);
    return family;
  }

  /** Two people in the order GEDCOM's `HUSB` and `WIFE` want them, as far as their sex says. */
  private inOrder(a: string, b?: string): [string | undefined, string | undefined] {
    const sexOf = (id: string | undefined) => (id === undefined ? undefined : this.byId.get(id)?.sex);
    if (b === undefined) return sexOf(a) === 'f' ? [undefined, a] : [a, undefined];
    const swap = (sexOf(a) === 'f' && sexOf(b) !== 'f') || (sexOf(b) === 'm' && sexOf(a) !== 'm');
    return swap ? [b, a] : [a, b];
  }

  /** Carers of one child, two together where they are a couple or share a child of their own, and otherwise one at a time. */
  private inCouples(carers: readonly BundleCarer[]): (readonly [BundleCarer, BundleCarer?])[] {
    const left = [...carers];
    const out: (readonly [BundleCarer, BundleCarer?])[] = [];
    for (let carer = left.shift(); carer; carer = left.shift()) {
      const at = left.findIndex(({ id }) => this.couples.has(coupleKey(carer!.id, id)));
      out.push(at < 0 ? [carer] : [carer, left.splice(at, 1)[0]!]);
    }
    return out;
  }

  private findFamilies(): void {
    for (const { id, parents = [] } of this.people) {
      const inSlot = (slot: 'father' | 'mother') => parents.find((parent) => parent.slot === slot)?.id;
      const [father, mother] = [inSlot('father'), inSlot('mother')];
      if (father === undefined && mother === undefined) continue;
      const family = this.familyOf(father, mother);
      if (father !== undefined && mother !== undefined) this.couples.add(coupleKey(father, mother));
      family.children.push(id);
      this.births.set(id, family);
    }
    for (const tie of this.model.data.ties) {
      this.couples.add(coupleKey(tie.a, tie.b));
      this.familyOf(...this.inOrder(tie.a, tie.b), undefined, true).ties.push(tie);
    }
    for (const { id, raisedBy = [] } of this.people) {
      const alike = new Map<string, BundleCarer[]>();
      for (const carer of raisedBy) {
        if (carer.kind !== 'adoptive' && carer.kind !== 'foster') continue;
        const key = JSON.stringify([carer.kind, carer.from, carer.to, carer.note]);
        (alike.get(key) ?? alike.set(key, []).get(key)!).push(carer);
      }
      const cares: Care[] = [];
      for (const carers of alike.values()) {
        for (const [carer, other] of this.inCouples(carers)) {
          const family = this.familyOf(...this.inOrder(carer.id, other?.id), ({ children }) => !children.includes(id), true);
          family.children.push(id);
          cares.push({ family, kind: carer.kind as Care['kind'], carer });
        }
      }
      if (cares.length > 0) this.cares.set(id, cares);
    }
  }

  private person(person: BundlePerson): void {
    const { out } = this;
    const { id } = person;
    out.record(this.xrefs.get(id)!, 'INDI');
    if (this.marked.has(id)) out.line(1, 'RESN', 'privacy');
    this.names(person);
    if (person.sex) out.line(1, 'SEX', person.sex.toUpperCase());
    if (person.born) this.event('BIRT', person.born);
    if (person.died) this.event('DEAT', person.died);
    else if (this.model.levels.get(id) === 'full' && this.model.source.people.get(id)!.data.living === false) out.line(1, 'DEAT', 'Y');
    const cares = this.cares.get(id) ?? [];
    for (const { family } of cares.filter(({ kind }) => kind === 'adoptive')) {
      this.event('ADOP', undefined);
      out.line(2, 'FAMC', family.xref);
      out.line(3, 'ADOP', family.husband === undefined ? 'WIFE' : family.wife === undefined ? 'HUSB' : 'BOTH');
    }
    if (person.place !== undefined) this.place(HOME_TYPE, person.place);
    for (const { id: place, note } of person.places ?? []) this.place(PLACE_TYPE, place, note);
    const birth = this.births.get(id);
    if (birth) {
      out.line(1, 'FAMC', birth.xref);
      out.line(2, 'PEDI', 'birth');
    }
    for (const { family, kind, carer } of cares) {
      out.line(1, 'FAMC', family.xref);
      out.line(2, 'PEDI', kind === 'adoptive' ? 'adopted' : 'foster');
      this.note(2, careNote(carer));
    }
    for (const family of this.spouseIn.get(id) ?? []) out.line(1, 'FAMS', family.xref);
    for (const carer of person.raisedBy ?? []) {
      if (carer.kind === 'adoptive' || carer.kind === 'foster') continue;
      out.line(1, 'ASSO', this.xrefs.get(carer.id)!);
      out.line(2, 'RELA', CARER_RELA[carer.kind ?? 'unsaid']);
      this.note(2, careNote(carer));
    }
    this.note(1, (person.story ?? []).map((paragraph) => plainText(parseInline(paragraph))).join('\n\n'));
    for (const { title, url, note } of person.sources ?? []) {
      out.line(1, 'SOUR', this.source(title, url));
      this.note(2, note ?? '');
    }
  }

  private names({ name, line, aka = [], placeholder }: BundlePerson): void {
    // A slash in a GEDCOM name marks off the surname and nothing else.
    const plain = (text: string) => oneLineOf(text.replaceAll('/', '-'));
    const written = plain(name);
    const surname = plain(line ?? '');
    const marked = surname !== '' && (written === surname || written.endsWith(` ${surname}`));
    this.out.short(1, 'NAME', marked ? `${written.slice(0, written.length - surname.length)}/${surname}/` : written, NAME_MOST);
    if (placeholder) this.out.line(2, 'TYPE', PLACEHOLDER_TYPE);
    for (const other of aka) {
      if (plain(other.name) === '') continue;
      this.out.short(1, 'NAME', plain(other.name), NAME_MOST);
      this.out.line(2, 'TYPE', 'aka');
    }
  }

  /** An event that is known to have happened, on a date if there is one. */
  private event(tag: string, date: FuzzyDate | undefined): void {
    this.out.line(1, tag, date ? '' : 'Y');
    if (date) this.out.line(2, 'DATE', writeDate(date));
  }

  private named(type: string, date?: FuzzyDate): void {
    this.out.line(1, 'EVEN');
    this.out.line(2, 'TYPE', type);
    if (date) this.out.line(2, 'DATE', writeDate(date));
  }

  private note(level: number, text: string): void {
    if (oneLineOf(text) !== '') this.out.long(level, 'NOTE', text.trim());
  }

  private place(type: string, id: string, note = ''): void {
    const { places } = this.model.data;
    const place = places[id]!;
    const names: string[] = [];
    let parts: string[] = [];
    const seen = new Set<string>();
    for (let at: string | undefined = id; at !== undefined && !seen.has(at) && places[at]; at = places[at]!.within) {
      seen.add(at);
      const name = oneLineOf(places[at]!.name);
      // A place's own name often ends with where it is.
      if (name === '' || names.some((inner) => inner.endsWith(name))) continue;
      names.push(name);
      parts = joined(parts, name.split(/\s*,\s*/));
    }
    this.named(type);
    const whole = parts.join(', ');
    this.out.short(2, 'PLAC', [...whole].length > PLACE_MOST ? (names[0] ?? '') : whole, PLACE_MOST);
    if (place.lat !== undefined && place.lon !== undefined) {
      this.out.line(3, 'MAP');
      this.out.line(4, 'LATI', degrees(place.lat, 'N', 'S'));
      this.out.line(4, 'LONG', degrees(place.lon, 'E', 'W'));
    }
    this.note(2, note);
  }

  private source(title: string, url: string | undefined): string {
    const key = JSON.stringify([title, url]);
    const known = this.sources.get(key) ?? { xref: `@S${this.sources.size + 1}@`, title: oneLineOf(title) || 'A source with no title', ...(url !== undefined && { url }) };
    this.sources.set(key, known);
    return known.xref;
  }

  private family({ xref, husband, wife, children, ties }: Family): void {
    const { out } = this;
    out.record(xref, 'FAM');
    // An engagement that ended at the couple's marriage has no ending of its own to write: the marriage says when.
    const weddings = new Set(ties.flatMap(({ kind, from }) => (kind === 'married' && from ? [writeDate(from)] : [])));
    for (const { kind, ended, from, to, note } of ties) {
      if (kind === 'married') this.event('MARR', from);
      else if (kind === 'engaged') this.event('ENGA', from);
      else this.named(TIE_TYPE[kind ?? 'unsaid'], from);
      this.note(2, note ?? '');
      if (kind === 'married' && ended === 'divorce') this.event('DIV', to);
      else if (kind === 'married' && ended === 'annulment') this.event('ANUL', to);
      else if (kind === 'engaged' && ended === undefined && to && weddings.has(writeDate(to))) continue;
      else if (ended ?? to) this.named(END_TYPE[ended ?? 'unsaid'], to);
    }
    if (husband !== undefined) out.line(1, 'HUSB', this.xrefs.get(husband)!);
    if (wife !== undefined) out.line(1, 'WIFE', this.xrefs.get(wife)!);
    for (const child of children) out.line(1, 'CHIL', this.xrefs.get(child)!);
  }
}

/** The parts of a place's name with those of the place around it, where what ends the first and begins the second is said once. */
function joined(inner: readonly string[], outer: readonly string[]): string[] {
  let shared = Math.min(inner.length, outer.length);
  while (!outer.slice(0, shared).every((part, i) => part === inner[inner.length - shared + i])) shared--;
  return [...inner, ...outer.slice(shared)];
}

/** Degrees as `N18.150944`, never with an exponent. */
function degrees(value: number, positive: string, negative: string): string {
  return `${value < 0 ? negative : positive}${Math.abs(value).toFixed(6).replace(/\.?0+$/, '')}`;
}

/** The family as a GEDCOM 5.5.1 file holding what the model does and no more. People in `marked` have their record marked as private. */
export function writeGedcom(model: FamilyModel, marked: ReadonlySet<string> = new Set()): { text: string; families: number; sources: number; cut: number } {
  return new Exporter(model, marked).run();
}
