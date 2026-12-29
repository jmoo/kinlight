import { dateSpan, formatDate, Id, ID_MAX, PublishLevel, WebUrl, FIRST_YEAR_AS_NUMBER, PLACE_NOTE_MAX, type CareKind, type DayNumber, type FuzzyDate, type SourcePerson, type SourcePlace } from '@kinlight/schema';
import { suggestId } from '../compile/read.js';
import type { Carer, Partner, PlaceEntry } from '../compile/refs.js';
import { coupleEvent, endNamed, isNamedByType, settle, tieInWords, tiesOf, typeOf, type Joined, type Tie, type Told } from './couples.js';
import { readDate } from './dates.js';
import { GedcomError, childOf, childrenOf, type Gedcom, type Line } from './read.js';
import { Report, quoted, type Counts } from './report.js';
import { ended, happened, isCertainlyPast, isDenied, isMarked, isNo, isVouchedFor, isYes, ownLines, placeOf, privateMarks, provenDeaths } from './said.js';
import { escapeStory, htmlToText, oneLineOf } from './text.js';
import { CARER_RELA, HOME_TYPE, PLACEHOLDER_TYPE, PLACE_TYPE } from './words.js';

export interface ImportedPerson {
  id: string;
  data: SourcePerson;
  /** Markdown. */
  story: string;
}

export interface Imported {
  people: ImportedPerson[];
  places: Map<string, SourcePlace>;
  /** The person offered first. */
  start: string;
  counts: Counts;
  report: Report;
}

type Source = NonNullable<SourcePerson['sources']>[number];

interface Person {
  id: string;
  line: Line;
  /** The families they are a partner in. */
  families: Family[];
  /** The event their birth is read from. */
  birth?: Line;
  /** The event that the file says they died in. */
  death?: Line;
  data: SourcePerson;
  /** Place id to why it belongs to their life, in the order found. */
  places: Map<string, string[]>;
  story: string;
}

interface Family {
  line: Line;
  husbands: Person[];
  wives: Person[];
  children: Set<Person>;
  /** The children that the family's own record lists. */
  listed: ReadonlySet<Person>;
  /** Whether the file marks its record as private. */
  marked: boolean;
  /** What the family's record says a child is to its husbands and to its wives. */
  pedigrees: Map<Person, Partial<Record<Side, Pedigree>>>;
}

type Side = 'husbands' | 'wives';
type Pedigree = 'birth' | CareKind;

/** The tags under a `CHIL` line, not GEDCOM's own, that say what the child is to each parent. */
const SIDES: readonly (readonly [string, Side])[] = [['_FREL', 'husbands'], ['_MREL', 'wives']];

const PEDIGREES: Record<string, Pedigree> = { natural: 'birth', biological: 'birth', birth: 'birth', step: 'step', adopted: 'adoptive', foster: 'foster', guardian: 'guardian' };

export const NOT_NAMED = 'Not yet named';

/** The longest story that is written, in characters. One longer is no story, and can be more than the checker can hold. */
const STORY_MOST = 100_000;

/** The most that import writes, in bytes, but for the copy of the file. */
export const FOLDER_MOST = 200 * 1024 * 1024;
export const tooLarge = () => new GedcomError(`the family in this file would make a folder of more than ${FOLDER_MOST / 1024 / 1024} MB, the most that import writes. Nothing was written. Look for a long note that many people share, and take it out in the program the file came from.`);

/** Events and attributes whose place is one in the person's life, with the word for each. */
const EVENTS: Record<string, string> = {
  BIRT: 'Birth',
  CHR: 'Christening',
  BAPM: 'Baptism',
  BLES: 'Blessing',
  ADOP: 'Adoption',
  BARM: 'Bar mitzvah',
  BASM: 'Bat mitzvah',
  FCOM: 'First communion',
  CONF: 'Confirmation',
  CHRA: 'Adult christening',
  EDUC: 'Education',
  GRAD: 'Graduation',
  OCCU: 'Occupation',
  RESI: 'Residence',
  PROP: 'Property',
  CENS: 'Census',
  EMIG: 'Emigration',
  IMMI: 'Immigration',
  NATU: 'Naturalization',
  ORDN: 'Ordination',
  RETI: 'Retirement',
  WILL: 'Will',
  DEAT: 'Death',
  BURI: 'Burial',
  CREM: 'Cremation',
  PROB: 'Probate',
  EVEN: 'Event',
  FACT: 'Event',
};

const COUPLE_EVENTS: Record<string, string> = { ENGA: 'Engagement', MARR: 'Marriage', DIV: 'Divorce', DIVF: 'Divorce filed', ANUL: 'Annulment', _DIV: 'Divorce', _MEND: 'End of marriage', _SEPR: 'Separation', _SEPARATED: 'Separation' };

/** Tags of things that are so of a person, and do not happen on a day. */
const ATTRIBUTES = ['OCCU', 'EDUC', 'PROP', 'RESI', 'FACT', 'EVEN'];

/** The lines under a person that point at someone else, whose sources are about both. */
const LINKS = ['ASSO', 'FAMS', 'FAMC'];

/** The lines of a person that are written even when the file marks one as private: the name they go by, and the links between parents and children. */
const KEPT_THOUGH_MARKED = ['NAME', 'SEX', 'FAMC', 'FAMS'];

/** How many further events of one tie the report gives in full. */
const REPEATS_NAMED = 20;

/** The most characters the report gives of words that were left out. */
const WORDS_MOST = 2000;

const LETTERS: Record<string, string> = { ß: 'ss', æ: 'ae', œ: 'oe', ø: 'o', ł: 'l', đ: 'd', ð: 'd', þ: 'th', ı: 'i' };

/** Gives out ids made from names, telling two alike apart by a number. */
class Ids {
  private readonly used = new Set<string>();
  private readonly next = new Map<string, number>();

  /** An id for a person holds no number from their name, which could be the year they were born. */
  forPerson(name: string): string {
    return this.take(name.normalize('NFKD').replace(/\d+/g, ' '));
  }

  forPlace(name: string): string {
    return this.take(name);
  }

  private take(name: string): string {
    const plain = name.toLowerCase().replace(/[ßæœøłđðþı]/g, (letter) => LETTERS[letter]!);
    const suggested = suggestId(plain).slice(0, ID_MAX - 9).replace(/-+$/, '');
    // `x-2` would begin with `x-`, which no id may.
    const base = suggested === 'x' ? 'someone-x' : suggested;
    let id = base;
    for (let n = this.next.get(base) ?? 2; this.used.has(id); n++) {
      id = `${base}-${n}`;
      this.next.set(base, n + 1);
    }
    this.used.add(id);
    return Id.parse(id);
  }
}

const dateValue = (date: FuzzyDate): string | number => {
  const plainYear = !date.to && !date.qualifier && date.month === undefined && date.year >= FIRST_YEAR_AS_NUMBER;
  return plainYear ? date.year : formatDate(date);
};

const sameText = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
const keyIn = <T,>(words: Record<string, T>, word: string): T | undefined => (Object.hasOwn(words, word) ? words[word] : undefined);

/** Turns the records of a GEDCOM file into the people and places of a family that has no mistakes. Null when it holds no people. Nothing is taken to have happened after `now`. */
export function importGedcom({ records, version }: Gedcom, now: Date): Imported | null {
  return new Importer(records, version, now.getUTCFullYear() * 10_000 + (now.getUTCMonth() + 1) * 100 + now.getUTCDate()).run();
}

class Importer {
  private readonly report = new Report();
  private readonly ids = new Ids();
  private readonly byXref = new Map<string, Line>();
  private readonly people = new Map<Line, Person>();
  private readonly families = new Map<Line, Family>();
  private readonly places = new Map<string, SourcePlace>();
  private readonly placeIds = new Map<string, string>();
  /** The places the file gives a position only for someone who may be living, so far as it has been read. */
  private readonly unplaced = new Set<SourcePlace>();
  /** Every line something was taken from. The rest are counted as left behind. */
  private readonly used = new Set<Line>();
  private ties = 0;
  /** The dates that the report has. */
  private readonly toldDates = new Set<Line>();
  private readonly notes = new Map<Line, string>();
  /** How many characters of the file's notes have been taken, counted once for each place they go. */
  private taken = 0;

  constructor(
    private readonly records: readonly Line[],
    private readonly version: 5 | 7,
    private readonly today: DayNumber,
  ) {}

  run(): Imported | null {
    for (const record of this.records) {
      if (record.xref === undefined) continue;
      if (this.byXref.has(record.xref)) this.report.add('links', `Two records are called ${quoted(record.xref)}. What names it was taken to mean the first, at line ${this.byXref.get(record.xref)!.at}, and not the one at line ${record.at}.`);
      else this.byXref.set(record.xref, record);
    }
    for (const line of this.records) if (line.tag === 'INDI') this.addPerson(line);
    if (this.people.size === 0) return null;
    for (const line of this.records) if (line.tag === 'FAM') this.addFamily(line);

    const everyone = [...this.people.values()];
    for (const person of everyone) this.readDates(person);
    for (const person of everyone) this.readLife(person);
    for (const family of this.families.values()) if (!isOpenCouple(family)) this.reportSources(citationsIn(family.line).given, () => this.describe(family));
    for (const person of everyone) this.readParents(person);
    this.dropAncestorLoops(everyone);
    for (const person of everyone) this.readAssociates(person);
    for (const person of everyone) this.dropParentsFromCarers(person);
    this.readTies();
    for (const person of everyone) this.finishPlaces(person);
    for (const place of this.unplaced) if (place.lat === undefined) this.report.add('withheld', `The position of ${quoted(place.name)}, which the file has only with events of people who may be living`);
    for (const { line } of everyone) this.reportDates(line, this.who(this.people.get(line)!));
    for (const family of this.families.values()) this.reportDates(family.line, this.describe(family));
    for (const record of this.records) this.countLeft(record, record.tag, this.people.get(record));

    for (const person of everyone) if (!hasDied(person)) this.reportLiving(person);
    return {
      people: everyone.map(({ id, data, story }) => ({ id, data, story })),
      places: this.places,
      start: (everyone.find((person) => isOpen(person) && person.story !== '') ?? everyone.find(isOpen) ?? everyone[0]!).id,
      counts: { people: everyone.length, places: this.places.size, ties: this.ties },
      report: this.report,
    };
  }

  private use<T extends Line | undefined>(line: T): T {
    if (line) this.used.add(line);
    return line;
  }

  private follow(line: Line): Line | undefined {
    return line.pointer === undefined ? undefined : this.byXref.get(line.pointer);
  }

  /** The person a line points at. Reports one that points at nobody. */
  private personAt(line: Line, where: string): Person | undefined {
    this.use(line);
    const person = this.people.get(this.follow(line)!);
    if (!person && line.pointer !== '@VOID@') this.report.add('links', `${where} names ${quoted(line.pointer ?? line.value)} as ${line.tag}, and there is no such person in the file (line ${line.at}).`);
    return person;
  }

  private readonly who = (person: Person): string => `${quoted(person.data.name)} (\`${person.id}\`)`;

  /** An event as the file has it, with the lines that say something of it, for the report. */
  private written(event: Line): string {
    this.use(event);
    const said = [...ownLines(event), ...childrenOf(event, 'TYPE').filter(({ value }) => oneLineOf(value) !== '')].sort((a, b) => a.at - b.at);
    for (const line of said) {
      this.use(line);
      this.toldDates.add(line);
    }
    return `${quoted([event, ...said].map(({ tag, value }) => `${tag} ${value}`.trim()).join('; '))}, at line ${event.at}`;
  }

  /** The date under an event, or the date's own line, reporting one that cannot be written. */
  private dateOf(event: Line | undefined, whose: () => string): FuzzyDate | undefined {
    const line = event && childOf(event, 'DATE');
    if (!line) return undefined;
    this.use(line);
    const read = readDate(line.value);
    if (read.ok) return read.date;
    this.reportDate(line, read.why, whose());
    return undefined;
  }

  private reportDate(line: Line, why: string, whose: string): void {
    const phrase = childOf(line, 'PHRASE');
    const words = line.value.trim() || phrase?.value.trim();
    if (!words || this.toldDates.has(line)) return;
    this.toldDates.add(line);
    for (const told of [line, phrase]) this.use(told);
    this.report.add('dates', `${whose}: ${quoted(words)}, because ${line.value.trim() === '' ? 'it is a phrase' : why}.`);
  }

  /** Reports every other date under a line that cannot be written, wherever it is. */
  private reportDates(under: Line, whose: string): void {
    for (const line of under.children) {
      const read = line.tag === 'DATE' && readDate(line.value);
      if (read && !read.ok) this.reportDate(line, read.why, `${keyIn(EVENTS, under.tag) ?? `\`${under.tag}\``} of ${whose}, at line ${line.at}`);
      this.reportDates(line, whose);
    }
  }

  // People

  private readName(line: Line): { name: string; surname: string } {
    this.use(line);
    let written = line.value;
    if (oneLineOf(written.replaceAll('/', ' ')) === '') {
      const piece = (tag: string) => oneLineOf(this.use(childOf(line, tag))?.value ?? '').replaceAll('/', ' ');
      const surname = [piece('SPFX'), piece('SURN')].filter(Boolean).join(' ');
      written = [piece('NPFX'), piece('GIVN'), surname && `/${surname}/`, piece('NSFX')].filter(Boolean).join(' ');
    }
    return { name: oneLineOf(written.replaceAll('/', ' ')), surname: oneLineOf(written.split('/')[1] ?? '') };
  }

  private addPerson(line: Line): void {
    this.use(line);
    const lines = childrenOf(line, 'NAME');
    const names = lines.map((name) => this.readName(name));
    const first = names.findIndex(({ name }) => name !== '');
    const { name, surname } = names[first] ?? { name: '', surname: '' };
    const data: SourcePerson = { name: name || NOT_NAMED };
    const type = lines[first] && childOf(lines[first], 'TYPE');
    const placeholder = name === '' || (type !== undefined && sameText(oneLineOf(type.value), PLACEHOLDER_TYPE));
    if (placeholder) {
      data.placeholder = true;
      if (name !== '') this.use(type);
    }
    const id = this.ids.forPerson(name);
    for (const other of lines) {
      const aliased = childOf(other, 'TYPE');
      if (aliased && sameText(oneLineOf(aliased.value), 'aka')) this.use(aliased);
    }
    const hidden = new Set(lines.filter((other, i) => i !== first && names[i]!.name !== '' && isMarked(other)));
    const aka = [...new Set(names.filter((_, i) => !hidden.has(lines[i]!)).map((other) => other.name))].filter((other) => other !== '' && other !== name);
    if (aka.length > 0) data.aka = aka;
    if (surname) data.line = surname;
    const person: Person = { id, line, families: [], data, places: new Map(), story: '' };
    this.people.set(line, person);
    for (const other of hidden) {
      for (const mark of privateMarks(other)) this.use(mark);
      this.report.add('marked', `${this.who(person)}: ${this.written(other)}`);
    }
    if (name === '') this.report.add('names', `\`${id}\`, at line ${line.at}`);
  }

  private reportLiving(person: Person): void {
    const { born } = person.data;
    const deaths = childrenOf(person.line, 'DEAT').map((death) => this.written(death));
    this.report.add('living', [this.who(person), born !== undefined && `born ${born}`, deaths.length > 0 && `whose death the file has as ${deaths.join(' and ')}`].filter(Boolean).join(', '));
  }

  /** Their sex, when they were born and died, and whether the file marks them as private. */
  private readDates(person: Person): void {
    const { line, data } = person;
    const sex = childOf(line, 'SEX');
    const letter = sex?.value.trim().toUpperCase();
    if (letter === 'F' || letter === 'M' || letter === 'X') data.sex = letter.toLowerCase() as 'f' | 'm' | 'x';
    if (letter === undefined || data.sex || letter === 'U') this.use(sex);

    const births = childrenOf(line, 'BIRT').filter((event) => !isMarked(event));
    const birth = (person.birth = this.use(births.find((event) => childOf(event, 'DATE')) ?? births[0]));
    const born = this.dateOf(birth, () => `The birth of ${this.who(person)}`);
    if (born) data.born = dateValue(born);
    this.readDeath(person);

    const marks = privateMarks(line);
    for (const mark of marks) this.use(mark);
    if (marks.length > 0) {
      data.publish = PublishLevel.options[0];
      this.report.add('restricted', this.who(person));
    }
    for (const event of line.children) {
      if (KEPT_THOUGH_MARKED.includes(event.tag) || !isMarked(event)) continue;
      for (const mark of privateMarks(event)) this.use(mark);
      this.report.add('marked', `${this.who(person)}: ${this.written(event)}`);
    }
  }

  /** When they died, if the file proves that they did. */
  private readDeath(person: Person): void {
    const { line, data } = person;
    const deaths = childrenOf(line, 'DEAT').filter((event) => !isMarked(event));
    const proven = provenDeaths(line, this.today);
    const isWritable = (date: Line) => readDate(date.value).ok && isCertainlyPast(date.value, this.today);
    const dateIn = (event: Line) => childrenOf(event, 'DATE').find(isWritable);
    const death = (person.death = this.use(proven.find(dateIn) ?? proven[0]));
    if (!death) {
      if (deaths.length > 0) this.report.add('unsaid', `The death of ${this.who(person)}, at line ${deaths[0]!.at}`);
      return;
    }
    const date = this.use(dateIn(death));
    const read = date && readDate(date.value);
    if (read?.ok) data.died = dateValue(read.date);
    else data.living = false;
    for (const other of childrenOf(death, 'DATE')) {
      const unproven = readDate(other.value);
      if (!unproven.ok || isWritable(other)) continue;
      this.reportDate(other, dateSpan(unproven.date).first > this.today ? 'it is in the future' : 'it could be a day still to come', `The death of ${this.who(person)}`);
    }
  }

  private readLife(person: Person): void {
    const { line, data } = person;
    this.readPlaces(person);
    const sources = this.readSources(person);
    if (sources.length > 0) data.sources = sources;
    const notes = [...childrenOf(line, 'NOTE'), ...childrenOf(line, 'SNOTE')].sort((a, b) => a.at - b.at).map((note) => this.noteText(note));
    const length = notes.reduce((sum, note) => sum + note.length, 0);
    if (length > STORY_MOST) this.report.add('stories', `${this.who(person)}: ${length.toLocaleString('en-US')} characters`);
    else person.story = notes.map((note) => escapeStory(this.take(note))).filter((text) => text !== '').join('\n\n');
  }

  /** What a `NOTE` or `SNOTE` says, itself or in the record it points at, as plain text. */
  private noteText(line: Line): string {
    this.use(line);
    const holder = line.pointer === undefined ? line : this.follow(line);
    if (!holder || (holder !== line && holder.tag !== 'NOTE' && holder.tag !== 'SNOTE')) {
      if (line.pointer !== '@VOID@') this.report.add('links', `A note at line ${line.at} is ${quoted(line.pointer!)}, and there is no such note in the file.`);
      return '';
    }
    this.use(holder);
    const known = this.notes.get(holder);
    if (known !== undefined) return known;
    const mime = childOf(holder, 'MIME');
    const html = this.version === 7 && mime !== undefined && /^text\/html\b/i.test(mime.value.trim());
    if (html) this.use(mime);
    const text = html ? htmlToText(holder.value) : holder.value;
    this.notes.set(holder, text);
    return text;
  }

  /** The text, once it is known that there is room for it. */
  private take(text: string): string {
    this.taken += text.length;
    if (this.taken > FOLDER_MOST) throw tooLarge();
    return text;
  }

  /** The notes under a line, on one line. */
  private notesUnder(line: Line): string {
    return line.children
      .filter(({ tag }) => tag === 'NOTE' || tag === 'SNOTE')
      .map((note) => oneLineOf(this.take(this.noteText(note))))
      .filter((text) => text !== '')
      .join(' ');
  }

  /** Every source cited for a person or anything of theirs, and for the couples they are one of when that gives away nothing of a living partner. Once each. */
  private readSources(person: Person): Source[] {
    const own = citationsIn(person.line, (event) => !this.isOwn(event));
    this.reportSources(own.held, () => this.who(person));
    const cited = [...own.given, ...person.families.filter(isOpenCouple).flatMap(({ line }) => citationsIn(line).given)];
    return [...new Map(cited.map((citation) => this.readCitation(citation)).map((source) => [[source.title, source.url, source.note].join('\n'), source])).values()];
  }

  private reportSources(citations: readonly Line[], whose: () => string): void {
    for (const { title, note } of citations.map((citation) => this.readCitation(citation))) this.report.add('withheld', `${whose()}: a source, ${quoted(title)}${note === undefined ? '' : `, ${quoted(note)}`}`);
  }

  /** The family that an adoption, or another event but a birth, points at. */
  private adoptersAt(event: Line): { family: Family | undefined } | undefined {
    const link = event.tag === 'BIRT' ? undefined : childOf(event, 'FAMC');
    return link && { family: this.families.get(this.follow(link)!) };
  }

  /** Whether an event tells of nobody but the person whose record it is in, or of others that the file says have died. */
  private isOwn(event: Line): boolean {
    const at = this.adoptersAt(event);
    return !at || (at.family !== undefined && !at.family.marked && areOpen(SIDES.flatMap(([, side]) => (adoptedBy(event, side) ? at.family![side] : []))));
  }

  private readCitation(line: Line): Source {
    this.use(line);
    const pageLine = this.use(childOf(line, 'PAGE'));
    const page = oneLineOf(pageLine?.value ?? '');
    const record = this.follow(line);
    let title = oneLineOf(line.value);
    let url: string | undefined;
    if (record?.tag === 'SOUR') {
      this.use(record);
      for (const tag of ['TITL', 'ABBR', 'AUTH', 'PUBL']) {
        const named = childOf(record, tag);
        title = oneLineOf(named?.value ?? '');
        if (title === '') continue;
        this.use(named);
        break;
      }
      const published = childOf(record, 'PUBL');
      const address = published?.value.trim() ?? '';
      if (address !== title && !/\s/.test(address) && WebUrl.safeParse(address).success) {
        url = address;
        this.use(published);
      }
    } else if (line.pointer !== undefined && line.pointer !== '@VOID@') {
      this.report.add('links', `A citation at line ${line.at} names ${quoted(line.pointer)}, and there is no such source in the file.`);
    }
    const note = [page, this.notesUnder(line)].filter(Boolean).join('. ').replace(/\.\. /g, '. ');
    return { title: title || 'A source with no title', ...(url !== undefined && { url }), ...(note !== '' && { note }) };
  }

  // Places

  /** The id of the place a `PLAC` line names, making the place the first time. Its position is taken only when `open`: the event is of nobody who may be living. */
  private placeAt(line: Line, open: boolean): string {
    const name = oneLineOf(line.value);
    this.use(line);
    const id = this.placeIds.get(name) ?? this.placeIds.set(name, this.ids.forPlace(name)).get(name)!;
    const place = this.places.get(id) ?? this.places.set(id, { name }).get(id)!;
    const map = childOf(line, 'MAP');
    if (!map) return id;
    if (!open) {
      this.unplaced.add(place);
      return id;
    }
    const lat = degrees(childOf(map, 'LATI'), 'NS', 90);
    const lon = degrees(childOf(map, 'LONG'), 'EW', 180);
    if (lat === undefined || lon === undefined) {
      this.report.add('places', `${quoted(name)}: its position at line ${map.at} could not be read.`);
    } else if (place.lat === undefined) {
      Object.assign(place, { lat, lon });
    } else if (place.lat !== lat || place.lon !== lon) {
      this.report.add('places', `${quoted(name)}: the file gives it more than one position. The first was kept, and not the one at line ${map.at}.`);
    }
    for (const read of [map, childOf(map, 'LATI'), childOf(map, 'LONG')]) this.use(read);
    return id;
  }

  private addPlace(person: Person, id: string, why: string): void {
    const reasons = person.places.get(id) ?? person.places.set(id, []).get(id)!;
    if (why !== '' && !reasons.includes(why)) reasons.push(why);
  }

  /** Whether the place of an event in someone's life is one they were in, as far as the file says. */
  private tookPlace(event: Line, { death }: Person): boolean {
    if (event.tag === 'BIRT') return true;
    return event.tag === 'DEAT' ? death !== undefined : !isNo(event);
  }

  private readPlaces(person: Person): void {
    const { line, data, birth } = person;
    for (const event of line.children) {
      const label = keyIn(EVENTS, event.tag);
      const at = placeOf(event);
      if (label === undefined || !at || isMarked(event) || !this.tookPlace(event, person)) continue;
      if (!this.isOwn(event)) {
        this.report.add('withheld', `${this.who(person)}: ${this.written(event)}`);
        continue;
      }
      const id = this.placeAt(at, isOpen(person));
      this.use(event);
      const type = typeOf(event);
      if (event.tag === 'EVEN' && (sameText(type, HOME_TYPE) || sameText(type, PLACE_TYPE))) {
        this.use(childOf(event, 'TYPE'));
        if (sameText(type, HOME_TYPE)) data.place ??= id;
        else this.addPlace(person, id, this.notesUnder(event));
        continue;
      }
      if (event === birth) data.place = id;
      const named = label === 'Event' && type !== '';
      if (named) this.use(childOf(event, 'TYPE'));
      const what = named ? type : label;
      const value = isYes(event) ? '' : oneLineOf(event.value);
      const isDated = event.tag !== 'DEAT' || childrenOf(event, 'DATE').slice(0, 1).some((date) => isCertainlyPast(date.value, this.today));
      const said = (words: string) => (isDated ? withDate(words, event, (date) => this.use(date)) : words);
      const fits = (words: string) => [...words].length <= PLACE_NOTE_MAX;
      const why = said(value === '' ? what : `${what}: ${value}`);
      if (!fits(why)) this.report.add('places', `${quoted(this.places.get(id)!.name)}, for ${this.who(person)}: a note on a place holds ${PLACE_NOTE_MAX} characters, so this was left out: ${quoted(why, WORDS_MOST)}.`);
      this.addPlace(person, id, [why, said(what), said(label)].find(fits)!);
    }
  }

  private finishPlaces(person: Person): void {
    const entries: PlaceEntry[] = [];
    for (const [id, reasons] of person.places) {
      let note = '';
      const left: string[] = [];
      for (const reason of reasons) {
        const longer = note === '' ? reason : `${note}; ${reason}`;
        if ([...longer].length <= PLACE_NOTE_MAX) note = longer;
        else left.push(reason);
      }
      if (left.length > 0) this.report.add('places', `${quoted(this.places.get(id)!.name)}, for ${this.who(person)}: a note on a place holds ${PLACE_NOTE_MAX} characters, and there was no room for ${left.map((reason) => quoted(reason, WORDS_MOST)).join(', ')}.`);
      entries.push(note === '' ? { id } : { id, note });
    }
    if (entries.length > 0) person.data.places = entries.map((entry) => (entry.note === undefined ? entry.id : entry));
  }

  // Families

  private addFamily(line: Line): void {
    this.use(line);
    const where = () => `The family at line ${line.at}`;
    const spouses = (tag: string) => [...new Set(childrenOf(line, tag).flatMap((spouse) => this.personAt(spouse, where()) ?? []))];
    const husbands = spouses('HUSB');
    const wives = spouses('WIFE').filter((wife) => {
      if (!husbands.includes(wife)) return true;
      this.report.add('links', `${where()} has ${this.who(wife)} as both husband and wife. They were kept as the husband.`);
      return false;
    });
    const children = new Set<Person>();
    const family: Family = { line, husbands, wives, children, listed: children, marked: isMarked(line), pedigrees: new Map() };
    for (const link of childrenOf(line, 'CHIL')) {
      const child = this.personAt(link, where());
      if (!child) continue;
      children.add(child);
      this.readPedigrees(link, child, family);
    }
    family.listed = new Set(children);
    for (const spouse of [...husbands, ...wives]) spouse.families.push(family);
    if (family.marked) {
      for (const mark of privateMarks(line)) this.use(mark);
      this.report.add('marked', `The family of ${this.describe(family)}, at line ${line.at}`);
    }
    this.families.set(line, family);
  }

  private readPedigrees(link: Line, child: Person, family: Family): void {
    for (const [tag, side] of SIDES) {
      const line = childOf(link, tag);
      const word = oneLineOf(line?.value ?? '');
      if (word === '' || family[side].length === 0) continue;
      this.use(line);
      const pedigree = keyIn(PEDIGREES, word.toLowerCase());
      if (pedigree) family.pedigrees.set(child, { [side]: pedigree, ...family.pedigrees.get(child) });
      else this.report.add('doubted', `${family[side].map(this.who).join(' and ')} as a parent of ${this.who(child)}: the file calls the link ${quoted(word)}.`);
    }
  }

  private familyAt(line: Line, person: Person): Family | undefined {
    this.use(line);
    const family = this.families.get(this.follow(line)!);
    if (!family && line.pointer !== '@VOID@') this.report.add('links', `${this.who(person)} is in the family ${quoted(line.pointer ?? line.value)}, and there is no such family in the file (line ${line.at}).`);
    return family;
  }

  /** Reports the families whose link to the child the file says is challenged or disproven, and gives the disproven. */
  private readStatuses(person: Person, links: readonly { family: Family; status: Line | undefined }[]): Set<Family> {
    const disproven = new Set<Family>();
    for (const { family, status } of links) {
      const word = status?.value.trim().toLowerCase();
      if (word !== 'disproven' && word !== 'challenged') continue;
      this.use(status);
      if (word === 'challenged') this.report.add('doubted', `${this.who(person)} as a child of ${this.describe(family)}: the file says this has been challenged.`);
      else if (!disproven.has(family)) {
        disproven.add(family);
        this.report.add('links', `${this.who(person)} as a child of ${this.describe(family)}, because the file says this has been disproven.`);
      }
    }
    return disproven;
  }

  private readParents(person: Person): void {
    const { line } = person;
    for (const spouse of childrenOf(line, 'FAMS')) this.familyAt(spouse, person);

    const links = childrenOf(line, 'FAMC').flatMap((link) => {
      const family = this.familyAt(link, person);
      return family ? [{ link, family, pedigree: this.use(childOf(link, 'PEDI'))?.value.trim().toLowerCase() ?? '', status: childOf(link, 'STAT') }] : [];
    });
    const disproven = this.readStatuses(person, links);

    const births: { family: Family; sure: boolean }[] = [];
    const addBirth = (family: Family, sure: boolean) => {
      const parents = withoutCarers(family, person);
      if (partnersOf(parents).length > 0) births.push({ family: parents, sure });
    };
    const named = new Set<Family>();
    const adopted = new Map<Family, Line | undefined>();
    const adoptions = childrenOf(line, 'ADOP').flatMap((event) => {
      const link = childOf(event, 'FAMC');
      const family = link && this.familyAt(link, person);
      if (!family || disproven.has(family)) return [];
      this.use(event);
      this.use(childOf(link, 'ADOP'));
      if (!adopted.has(family)) adopted.set(family, undefined);
      const from = isMarked(event) ? undefined : this.dateOf(event, () => `The adoption of ${this.who(person)}`);
      const own = this.isOwn(event);
      if (from && !own) this.report.add('withheld', `${this.who(person)}: the date of an adoption, ${this.written(event)}`);
      return [{ event, family, ...(from && own && { from }) }];
    });
    const isAdopter = (family: Family, side: Side) => adoptions.some((adoption) => adoption.family === family && adoptedBy(adoption.event, side));
    /** `ADOP HUSB` says that only the husband adopted, so the wife is still a parent as the family has her. */
    const withoutAdopters = (family: Family): Family => ({ ...family, husbands: isAdopter(family, 'husbands') ? [] : family.husbands, wives: isAdopter(family, 'wives') ? [] : family.wives });

    /** The link, when the notes on it tell of nobody who may be living. */
    const noted = (link: Line, family: Family): Line | undefined => {
      if (isOpenFamily(family)) return link;
      const note = this.notesUnder(link);
      if (note !== '') this.report.add('withheld', `${this.who(person)}, as a child of ${this.describe(family)}: a note, ${quoted(note, WORDS_MOST)}`);
      return undefined;
    };
    for (const { link, family, pedigree } of links) {
      named.add(family);
      family.children.add(person);
      if (disproven.has(family)) continue;
      switch (pedigree) {
        case '':
        case 'birth': {
          if (links.some((other) => other.family === family && other.pedigree === 'adopted')) break;
          addBirth(pedigree === 'birth' ? family : withoutAdopters(family), pedigree === 'birth');
          break;
        }
        case 'adopted':
          adopted.set(family, link);
          break;
        case 'foster': {
          const note = noted(link, family);
          for (const carer of [...sideAs('foster', family, person, 'husbands'), ...sideAs('foster', family, person, 'wives')]) this.addCarer(person, { id: carer.id, kind: 'foster' }, carer, note);
          break;
        }
        default:
          this.report.add('links', `${this.who(person)} as a child of ${this.describe(family)}, because the file calls the link ${quoted(pedigree)}.`);
      }
    }
    for (const [family, link] of adopted) {
      const events = adoptions.filter((adoption) => adoption.family === family);
      const note = link && noted(link, family);
      // The one of two parents who did not adopt a child that their family lists was a parent already.
      const isParent = events.length > 0 && family.listed.has(person) && !links.some((other) => other.family === family && other.pedigree === 'foster');
      for (const [, side] of SIDES) {
        for (const carer of sideAs('adoptive', family, person, side)) {
          const event = events.find((adoption) => adoptedBy(adoption.event, side));
          if (events.length === 0 || event) this.addCarer(person, { id: carer.id, kind: 'adoptive', ...(event?.from && { from: dateValue(event.from) }) }, carer, note);
          else if (link && !isParent) this.report.add('links', `${this.who(carer)} and ${this.who(person)}, because the file says that ${this.who(person)} was adopted into their family, and not by them.`);
        }
      }
      if (isParent && !births.some((birth) => birth.family.line === family.line)) addBirth(withoutAdopters(family), false);
    }

    const birthLink = childrenOf(line, 'BIRT').flatMap((event) => childOf(event, 'FAMC') ?? [])[0];
    const atBirth = birthLink && this.familyAt(birthLink, person);
    if (atBirth && !disproven.has(atBirth)) {
      const known = births.find(({ family }) => family.line === atBirth.line);
      if (known) known.sure = true;
      else addBirth(atBirth, true);
      atBirth.children.add(person);
      named.add(atBirth);
    }
    for (const family of this.childIn.get(person) ?? []) {
      if (!named.has(family) && !adoptions.some((a) => a.family === family)) addBirth(family, false);
      named.add(family);
    }
    for (const family of named) {
      if (disproven.has(family)) continue;
      const pedigrees = family.pedigrees.get(person) ?? {};
      for (const [, side] of SIDES) {
        const kind = pedigrees[side];
        if (kind !== undefined && kind !== 'birth') for (const carer of family[side]) this.addCarer(person, { id: carer.id, kind }, carer);
      }
      if (!births.some((birth) => birth.family.line === family.line) && Object.values(pedigrees).includes('birth')) {
        births.push({ family: { ...family, husbands: pedigrees.husbands === 'birth' ? family.husbands : [], wives: pedigrees.wives === 'birth' ? family.wives : [] }, sure: true });
      }
    }
    // A family that only one parent is taken from comes last, since another may have both.
    const rank = ({ family, sure }: { family: Family; sure: boolean }) => (partnersOf(family).length < partnersOf(this.families.get(family.line)!).length ? 2 : sure ? 0 : 1);
    const known = births.sort((x, y) => rank(x) - rank(y));
    this.writeParents(person, known.map(({ family }) => family));
  }

  /** Each person to the families that list them as a child, as the family records have it. */
  private get childIn(): Map<Person, Family[]> {
    if (this.childInFamilies) return this.childInFamilies;
    const found = new Map<Person, Family[]>();
    for (const family of this.families.values()) {
      for (const child of family.children) (found.get(child) ?? found.set(child, []).get(child)!).push(family);
    }
    return (this.childInFamilies = found);
  }
  private childInFamilies: Map<Person, Family[]> | undefined;

  private describe({ line, husbands, wives }: Family): string {
    const parents = [...husbands, ...wives].map(this.who);
    return parents.length > 0 ? parents.join(' and ') : `the family at line ${line.at}`;
  }

  private writeParents(person: Person, families: readonly Family[]): void {
    const { data } = person;
    const [first, ...others] = families;
    if (!first) return;
    const drop = (parent: Person, why: string) => this.report.add('links', `${this.who(parent)} as a parent of ${this.who(person)}, because ${why}.`);
    const place = (parent: Person, slot: 'father' | 'mother') => {
      if (parent === person) return drop(parent, 'nobody is their own parent');
      if (data[slot] === undefined) data[slot] = parent.id;
      else {
        const other = slot === 'father' ? 'mother' : 'father';
        if (data[other] === undefined) data[other] = parent.id;
        else drop(parent, 'they already have two');
      }
    };
    // One of each first, so that a second husband takes the other place only when no wife does.
    for (const [parent, slot] of [
      [first.husbands[0], 'father'],
      [first.wives[0], 'mother'],
      ...first.husbands.slice(1).map((p) => [p, 'father'] as const),
      ...first.wives.slice(1).map((p) => [p, 'mother'] as const),
    ] as const) {
      if (parent) place(parent, slot);
    }
    for (const family of others) {
      for (const parent of [...family.husbands, ...family.wives]) {
        if (parent.id !== data.father && parent.id !== data.mother) drop(parent, `the file gives them a second family by birth, at line ${family.line.at}`);
      }
    }
  }

  /** Takes out one parent link of every loop in which people descend from themselves. */
  private dropAncestorLoops(everyone: readonly Person[]): void {
    const byId = new Map(everyone.map((person) => [person.id, person]));
    const slots = ['father', 'mother'] as const;
    const state = new Map<Person, 'open' | 'done'>();
    for (const start of everyone) {
      if (state.has(start)) continue;
      state.set(start, 'open');
      const trail = [{ person: start, next: 0 }];
      while (trail.length > 0) {
        const at = trail.at(-1)!;
        const slot = slots[at.next++];
        if (slot === undefined) {
          state.set(at.person, 'done');
          trail.pop();
          continue;
        }
        const parent = byId.get((at.person.data[slot] as string | undefined) ?? '');
        if (!parent) continue;
        if (state.get(parent) === 'open') {
          delete at.person.data[slot];
          this.report.add('links', `${this.who(parent)} as a parent of ${this.who(at.person)}, because that would make someone their own ancestor.`);
        } else if (!state.has(parent)) {
          state.set(parent, 'open');
          trail.push({ person: parent, next: 0 });
        }
      }
    }
  }

  private readonly carers = new Map<Person, Map<Person, Carer>>();

  private addCarer(person: Person, carer: Carer, who: Person, noted?: Line): void {
    const drop = (why: string) => this.report.add('links', `${this.who(who)} as someone who raised ${this.who(person)}, because ${why}.`);
    if (who === person) return drop('nobody raises themselves');
    if (this.carers.get(who)?.has(person)) return drop('the file also says that they were raised by them');
    const mine = this.carers.get(person) ?? this.carers.set(person, new Map()).get(person)!;
    const known = mine.get(who);
    if (known) {
      if (known.kind !== carer.kind && carer.kind !== undefined) drop(`the file gives more than one kind of care, and ${known.kind ?? 'the first'} was kept`);
      else if (known.from === undefined && carer.from !== undefined) known.from = carer.from;
      return;
    }
    const note = noted ? this.notesUnder(noted) : '';
    const entry = note === '' ? carer : { ...carer, note };
    mine.set(who, entry);
    (person.data.raised_by ??= []).push(entry);
  }

  /** Takes out of those who raised someone the ones who are written as their parents. */
  private dropParentsFromCarers(person: Person): void {
    const { data } = person;
    const carers = this.carers.get(person);
    if (!carers) return;
    for (const [who, { kind }] of carers) {
      if (who.id !== data.father && who.id !== data.mother) continue;
      carers.delete(who);
      this.report.add('links', `${this.who(who)} as someone who raised ${this.who(person)}${kind === undefined ? '' : ` (${kind})`}, because they are written as a parent.`);
    }
    if (carers.size > 0) data.raised_by = [...carers.values()];
    else delete data.raised_by;
  }

  /** People named as a guardian or in another word for someone who raised them. */
  private readAssociates(person: Person): void {
    for (const line of childrenOf(person.line, 'ASSO')) {
      if (isMarked(line)) continue;
      const role = childOf(line, 'RELA') ?? childOf(line, 'ROLE');
      const phrase = role && childOf(role, 'PHRASE');
      const kind = careKind(phrase?.value ?? role?.value ?? '');
      if (kind === undefined) continue;
      const carer = this.personAt(line, this.who(person));
      this.use(role);
      this.use(phrase);
      if (carer) this.addCarer(person, kind === 'unsaid' ? { id: carer.id } : { id: carer.id, kind }, carer, line);
    }
  }

  // Couples

  private readTies(): void {
    const couples = new Map<string, { a: Person; b: Person; families: Family[] }>();
    for (const family of this.families.values()) {
      const [a, b, ...more] = partnersOf(family);
      if (more.length > 0) this.report.add('links', `The family at line ${family.line.at} has ${more.length + 2} partners, and a couple is two, so no tie was written between ${this.describe(family)}.`);
      if (!a || !b || more.length > 0) {
        for (const event of family.line.children) if (coupleEvent(event)) this.report.add('links', `${this.written(event)}, of ${this.describe(family)}, because the family does not name two partners.`);
        continue;
      }
      const key = [a.id, b.id].sort().join(' ');
      (couples.get(key) ?? couples.set(key, { a, b, families: [] }).get(key)!).families.push(family);
    }
    for (const { a, b, families } of couples.values()) this.writeTies(a, b, families);
  }

  private writeTies(a: Person, b: Person, families: readonly Family[]): void {
    const told: Told[] = [];
    for (const family of families) for (const event of this.eventsOf(family)) told.push(event);
    const { ties, joined } = tiesOf(told);
    const isPrivate = families.some(({ marked }) => marked) || told.some(({ secret }) => secret);
    // A family of two and nobody else is in the file only to say that they were a couple.
    if (ties.length === 0 && !isPrivate && families.some(({ children }) => children.size === 0)) ties.push({ notes: [] });

    const { kept, lost } = settle(ties, isPrivate);
    const couple = `${this.who(a)} and ${this.who(b)}`;
    const written = new Set(kept);
    for (const one of joined) this.reportJoined(one, couple, written.has(one.into));
    for (const tie of ties) if (tie.secret && !tie.stray) this.report.add('marked', `A tie between ${couple} (${tieInWords({ kind: tie.kind, from: tie.from, notes: [] })}), because of an event that the file marks as private`);
    const another = ties.some(({ secret }) => secret) ? 'the file marks an event of theirs as private, and this would say more than the rest of the file does' : 'they have another, and each needs a date of its own on which it began';
    for (const tie of lost) this.report.add('links', `A tie between ${couple} (${[tieInWords(tie), ...tie.notes].join('; ')}), because ${another}.`);

    for (const tie of kept) (a.data.partners ??= []).push(partnerEntry(b.id, tie));
    this.ties += kept.length;
    if (ties.length === 0 && !isPrivate) this.report.add('couples', couple);
  }

  private reportJoined({ why, into, events, tie, ties = [] }: Joined, couple: string, isWritten: boolean): void {
    const isDoubtful = why === 'repeats' || why === 'ending';
    if (!isWritten && !isDoubtful) return;
    const named = events.slice(0, REPEATS_NAMED).map(({ event }) => this.written(event));
    if (events.length > named.length) named.push(`${events.length - named.length} more`);
    const say = (text: string) => this.report.add('joined', text);
    switch (why) {
      case 'ceremonies':
        return say(`The marriage of ${couple} is in the file ${events.length + 1} times with no divorce between. It was written once, and these are the others: ${named.join('; ')}.`);
      case 'engagements':
        return say(`${couple} are in the file as engaged when they were already ${into.kind === 'engaged' ? 'engaged' : 'married'}. It is in the note of the ${into.kind === 'engaged' ? 'engagement' : 'marriage'}: ${named.join('; ')}.`);
      case 'endings':
        return say(`${couple} have more than one end to one tie in the file, with nothing begun between. It was written with one of them, a divorce or an annulment before any other, and the rest are in its note: ${named.join('; ')}.`);
      case 'engagement':
        return say(`${couple} are in the file as ${tieInWords(tie!)}, and as married. ${tie!.from ? 'The engagement is in the note of the marriage.' : 'Only the marriage was written.'}`);
      case 'repeats':
        return say(`${couple} are in the file as ${shortList(ties, 'also as ')}, and nothing in it says that this certainly began after they had parted. It was taken for another record of the tie that ended${isWritten ? ', and any date is in its note' : ', which was not written'}.`);
      case 'ending':
        return say(`${couple} are in the file as ${ties.join('; ')}, and nothing in it says that this certainly began after they had parted: ${named.join('; ')}. That was taken to be the end of it${isWritten ? '' : ', and it was not written'}.`);
    }
  }

  /** The events of a couple in one family record that are taken to have happened, in the order of the file. */
  private eventsOf(family: Family): Told[] {
    const of = () => this.describe(family);
    const events: Told[] = [];
    for (const event of family.line.children) {
      // `NO MARR` says that they did not marry, and nothing of what they were.
      if (event.tag === 'NO' && event.value.trim().toUpperCase() === 'MARR' && !childOf(event, 'DATE')) this.use(event);
      const said = coupleEvent(event);
      if (!said) {
        if (isNamedByType(event) || event.tag.startsWith('_')) this.report.add('unknown', `${of()}: ${this.written(event)}`);
        continue;
      }
      const name = COUPLE_EVENTS[event.tag] ?? (typeOf(event) || 'Event');
      const secret = family.marked || isMarked(event);
      const isVouched = isVouchedFor(event, this.today);
      const isSo = said.is === 'end' ? ended(event) : isNamedByType(event) ? !isDenied(event, this.today) : happened(event, this.today);
      if (secret) {
        for (const mark of privateMarks(event)) this.use(mark);
        this.report.add('marked', `The ${name.toLowerCase()} of ${of()}: ${this.written(event)}`);
        if (isSo) events.push({ event, said, note: '', secret, ...this.secretDate(event) });
        continue;
      }
      if (!isSo) {
        this.report.add('unsaid', `The ${name.toLowerCase()} of ${of()}: ${this.written(event)}`);
        continue;
      }
      if (said.is === 'end' && !isVouched) this.report.add('endings', `${of()}: ${this.written(event)}`);
      // A marriage or an engagement of a kind that has a word for an ending in it is still only the start of a tie.
      if (said.is === 'start' && !isNamedByType(event) && endNamed(typeOf(event)) !== undefined) this.report.add('unknown', `${of()}: ${this.written(event)}`);
      this.use(event);
      if (isNamedByType(event)) this.use(childOf(event, 'TYPE'));
      const date = this.dateOf(event, () => `The ${name.toLowerCase()} of ${of()}`);
      events.push({ event, said, note: this.notesUnder(event), secret, ...(date && { date }) });
      const place = placeOf(event);
      if (!place) continue;
      if (isOpenCouple(family)) for (const person of partnersOf(family)) this.addPlace(person, this.placeAt(place, true), withDate(COUPLE_EVENTS[event.tag] ?? 'Event', event, () => {}));
      else this.report.add('withheld', `${of()}: ${this.written(event)}`);
    }
    return events;
  }

  /** The date of an event that is only to be put in order, and never written. */
  private secretDate(event: Line): { date?: FuzzyDate } {
    const read = readDate(childOf(event, 'DATE')?.value ?? '');
    return read.ok ? { date: read.date } : {};
  }

  // What is left behind

  private countLeft(line: Line, path: string, person: Person | undefined): void {
    if (person && line.tag === 'OBJE') this.reportFile(line, person);
    if (!this.used.has(line)) {
      this.report.leave(path);
      if (person) for (const child of line.children) this.findFiles(child, person);
      return;
    }
    for (const child of line.children) this.countLeft(child, `${path}.${child.tag}`, person);
  }

  private findFiles(line: Line, person: Person): void {
    if (line.tag === 'OBJE') this.reportFile(line, person);
    for (const child of line.children) this.findFiles(child, person);
  }

  private reportFile(line: Line, person: Person): void {
    const record = this.follow(line);
    const holder = record?.tag === 'OBJE' ? record : line;
    const files = childrenOf(holder, 'FILE').map((file) => file.value);
    const title = [holder, ...childrenOf(holder, 'FILE')].map((at) => childOf(at, 'TITL')?.value ?? '').find((text) => oneLineOf(text) !== '');
    this.report.add('files', `${this.who(person)}: ${[title, ...files].filter((text) => text !== undefined && oneLineOf(text) !== '').map((text) => quoted(text!)).join(', ') || `an object at line ${line.at}`}`);
  }
}

/** The first of a list in full, and how many more there are. */
const shortList = (list: readonly string[], join: string): string => [...list.slice(0, REPEATS_NAMED), ...(list.length > REPEATS_NAMED ? [`${list.length - REPEATS_NAMED} more`] : [])].join(`; ${join}`);

const CARE_WORDS: Record<string, CareKind | 'unsaid'> = {
  ...Object.fromEntries(Object.entries(CARER_RELA).map(([kind, word]) => [plainWord(word), kind as CareKind | 'unsaid'])),
  ...Object.fromEntries((['step', 'foster', 'adoptive'] as const).flatMap((kind) => ['father', 'mother', 'parent'].map((parent) => [`${kind}${parent}`, kind]))),
};

function plainWord(text: string): string {
  return text.toLowerCase().replace(/[^a-z]/g, '');
}

function careKind(role: string): CareKind | 'unsaid' | undefined {
  return keyIn(CARE_WORDS, plainWord(role));
}

/** The family without those of its partners who, by its record, are something other than a parent to the child. */
function withoutCarers(family: Family, child: Person): Family {
  const { husbands = 'birth', wives = 'birth' } = family.pedigrees.get(child) ?? {};
  return { ...family, husbands: husbands === 'birth' ? family.husbands : [], wives: wives === 'birth' ? family.wives : [] };
}

/** The husbands or the wives of a family that has a child in its care, but for those its record says are something else to that child. */
const sideAs = (kind: CareKind, family: Family, child: Person, side: Side): readonly Person[] => ((family.pedigrees.get(child)?.[side] ?? kind) === kind ? family[side] : []);

/** Whether an adoption is said to be by the husbands or by the wives of the family it points at. */
const adoptedBy = (event: Line, side: Side): boolean => {
  const link = childOf(event, 'FAMC');
  return ((link && childOf(link, 'ADOP')?.value.trim().toUpperCase()) ?? '') !== (side === 'husbands' ? 'WIFE' : 'HUSB');
};

/** The citations in a record, at any depth, but for those of a child's place in a family: the ones to take as its own, and the ones held back. */
function citationsIn(record: Line, isHeld: (event: Line) => boolean = () => false): { given: Line[]; held: Line[] } {
  const found: { given: Line[]; held: Line[] } = { given: [], held: [] };
  const look = (under: Line, into: Line[]) => {
    for (const child of under.children) {
      if (child.tag === 'SOUR') into.push(child);
      else if (!child.tag.startsWith('_') && child.tag !== 'OBJE' && child.tag !== 'CHIL') look(child, LINKS.includes(child.tag) || isMarked(child) || isHeld(child) ? found.held : into);
    }
  };
  look(record, found.given);
  return found;
}

const partnersOf = ({ husbands, wives }: Family): Person[] => [...husbands, ...wives];

/** Whether the file says that someone has died. */
const hasDied = ({ data }: Person): boolean => data.died !== undefined || data.living === false;

/** Whether the file says that someone has died and does not mark them as private. */
const isOpen = (person: Person): boolean => hasDied(person) && person.data.publish === undefined;

/** Whether what a family says of its partners as a couple may be written in a file of either. */
const isOpenCouple = (family: Family): boolean => partnersOf(family).length > 1 && isOpenFamily(family);

/** Whether there are people here, and the file says that each has died and marks none as private. */
const areOpen = (people: readonly Person[]): boolean => people.length > 0 && people.every(isOpen);
const isOpenFamily = (family: Family): boolean => !family.marked && areOpen(partnersOf(family));

function partnerEntry(id: string, { kind, ended, from, to, notes }: Tie): Partner | string {
  const entry: Partner = { id };
  if (kind) entry.kind = kind;
  if (ended) entry.ended = ended;
  if (from) entry.from = dateValue(from);
  if (to) entry.to = dateValue(to);
  if (notes.length > 0) entry.note = notes.join(' ');
  return Object.keys(entry).length === 1 ? id : entry;
}

/** The label with the event's date in words, when it has one that can be read. */
function withDate(label: string, event: Line, used: (date: Line) => void): string {
  const line = childOf(event, 'DATE');
  const read = line && readDate(line.value);
  if (!read?.ok) return label;
  used(line!);
  return `${label}, ${read.words}`;
}

/** `N18.15` or `-18.15` as a number of degrees, or undefined when it is not one within `most`. */
function degrees(line: Line | undefined, [positive, negative]: string, most: number): number | undefined {
  const [, letter, number] = /^([NSEW]?)\s*(-?\d{1,3}(?:\.\d{1,15})?)$/.exec(line?.value.trim().toUpperCase() ?? '') ?? [];
  if (number === undefined || (letter && letter !== positive && letter !== negative)) return undefined;
  const value = Number(number) * (letter === negative ? -1 : 1) + 0;
  return Math.abs(value) <= most ? value : undefined;
}
