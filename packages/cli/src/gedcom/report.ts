import { countPeople, plural } from '../compile/diagnostics.js';
import type { Gedcom } from './read.js';
import { escapeMarkdownLine, oneLineOf, shorten } from './text.js';

/** What import says of each thing it could not write, in the order the report gives them. */
export const SECTIONS = {
  living: {
    title: 'People with no death in the file',
    about: 'Until you say otherwise, Kinlight takes each of them to be living and shows only their name, sex and family links, unless they were born long ago. Where the file has a death with no `Y` and no date that is certainly past, its lines are given. Write `living: true` in the file of each one who is living, and `died` or `living: false` for each one who has died.',
  },
  couples: {
    title: 'Couples the file does not say were married or partners',
    about: 'Each has a child together and nothing more. Kinlight does not take that for a marriage. If you know what they were to each other, add an entry to `partners` in one of their files.',
  },
  joined: {
    title: 'Couples with several events for one tie',
    about: 'Each tie has one entry in Kinlight, whichever records of the file tell of it. What else the file has, such as a second ceremony, is in the note of that entry. No tie was written as standing unless it certainly began after every end the file gives the couple. If they were two ties, write each with its own `from`.',
  },
  withheld: {
    title: 'Facts about people who may be living',
    about: 'A marriage, an adoption or a link in the file is about more than one person, and Kinlight shows the whole file of someone who has died. So where the file does not say that everyone a fact is about has died, or marks one of them as private, the fact is here and in nobody’s file. The position of a place is here when only such people give it.',
  },
  marked: {
    title: 'Families and events the file marks as private',
    about: 'Nothing of these was written, nor any tie that would say more of a couple than the file wants known. The links between parents and children were.',
  },
  endings: {
    title: 'Couples taken to have parted',
    about: 'The file has a line for the end of each of these ties, and does not vouch for it with a date, a place or a `Y`. The tie was taken as ended all the same, since a sky shows less of one that is over. If they did not part, take `ended` out of the entry in `partners`.',
  },
  unknown: {
    title: 'Events of couples that import does not understand',
    about: 'Nothing was written of these. If one of them ended the marriage, say so in their files, with `ended` in the entry in `partners`: until then a sky shows them as together.',
  },
  links: { title: 'Links between people that were not written', about: 'Kinlight cannot hold these as the file has them.' },
  doubted: { title: 'Links the file casts doubt on', about: 'Each was written all the same. If you know better, change it in the child’s file.' },
  dates: { title: 'Dates that were not written', about: 'Each is given as the file has it. Write the nearest date you can stand behind.' },
  unsaid: { title: 'Events the file does not say happened', about: 'A death is taken as said only for a `Y` or a date that is certainly past, and a marriage or an engagement for a `Y`, a date or a place. None of these has that, or a word such as `living` or `not married` denies it. So nobody was taken to have died or married because of it.' },
  names: { title: 'People with no name', about: 'Each is written as a placeholder, `Not yet named`.' },
  stories: { title: 'Stories too long to write', about: 'The notes on each of these people come to more than a story can hold, so none of them was written. They are in the copy of the GEDCOM file beside this report.' },
  places: { title: 'Places', about: 'What could not be kept about a place.' },
  restricted: { title: 'People the file marks as private', about: 'Each has `publish: name-only` in their file, so that a sky shows their name, sex and family links and no more, whether or not they are living. To show more of one of them, change that line.' },
  files: { title: 'Pictures and other files', about: 'None was copied. To show one, put it in `media/` and name it in the person’s file.' },
} as const;

export type Section = keyof typeof SECTIONS;

/** Words from the file, at most `most` characters of them, safe to stand in the report's Markdown. */
export const quoted = (text: string, most = 120): string => `“${escapeMarkdownLine(shorten(oneLineOf(text), most))}”`;

export class Report {
  private readonly found = new Map<Section, string[]>();
  /** How many of each kind of GEDCOM line were left behind, by its tag and those it was under. */
  readonly left = new Map<string, number>();

  add(section: Section, text: string): void {
    const list = this.found.get(section) ?? this.found.set(section, []).get(section)!;
    list.push(text);
  }

  leave(tag: string): void {
    this.left.set(tag, (this.left.get(tag) ?? 0) + 1);
  }

  list(section: Section): readonly string[] {
    return this.found.get(section) ?? [];
  }
}

export interface Counts {
  people: number;
  places: number;
  ties: number;
}

/** The counts as sentences, one to a line. */
export function countLines({ people, places, ties }: Counts, report: Report): string[] {
  const left = [...report.left.values()].reduce((sum, n) => sum + n, 0);
  const lines = [
    `${countPeople(people)}, ${plural(ties, 'tie')} between couples and ${plural(places, 'place')} written.`,
    ...(Object.keys(SECTIONS) as Section[]).map((section) => {
      const n = report.list(section).length;
      return n > 0 && `${SECTIONS[section].title}: ${n}.`;
    }),
    left > 0 && `Other lines of the file left behind: ${left}.`,
  ];
  return lines.filter((line) => line !== false);
}

/** The whole report, as Markdown. */
export function writeReport(name: string, { skipped, skippedCount, remarks }: Gedcom, counts: Counts, report: Report): string {
  const lines = [`# What came from ${escapeMarkdownLine(name)}`, '', ...countLines(counts, report).map((line) => `- ${line}`)];
  if (skippedCount > 0) lines.push(`- Lines of the file that could not be read: ${skippedCount}.`);
  if (remarks.length > 0) lines.push('', '## About the file', '', ...remarks.map((remark) => `- ${escapeMarkdownLine(remark)}`));
  for (const section of Object.keys(SECTIONS) as Section[]) {
    const list = report.list(section);
    if (list.length === 0) continue;
    lines.push('', `## ${SECTIONS[section].title}`, '', SECTIONS[section].about, '');
    for (const text of list) lines.push(`- ${text}`);
  }
  if (report.left.size > 0) {
    lines.push('', '## Left behind', '', 'How many lines of each kind have no home in a Kinlight file, by their GEDCOM tags. The lines under each were left with it. All of them are still in the copy of the GEDCOM file beside this report.', '');
    for (const [path, count] of [...report.left].sort(([a, m], [b, n]) => n - m || (a < b ? -1 : 1))) lines.push(`- \`${path}\`: ${count}`);
  }
  if (skipped.length > 0) {
    lines.push('', '## Lines that could not be read', '', ...skipped.map(({ at, why }) => `- Line ${at}: ${why}.`));
    if (skippedCount > skipped.length) lines.push(`- And ${skippedCount - skipped.length} more.`);
  }
  return `${lines.join('\n')}\n`;
}
