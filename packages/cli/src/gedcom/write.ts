import { clean, oneLineOf, shorten } from './text.js';

/** The longest line 5.5.1 allows, with its level, its tag and the end of the line. */
const LONGEST = 255;

const escaped = (text: string): string => text.replaceAll('@', '@@');

/** Writes the lines of a GEDCOM 5.5.1 file. Text given to it is cleaned, and each `@` in it doubled. */
export class GedcomWriter {
  private readonly lines: string[] = [];
  /** How many values were longer than GEDCOM lets them be. */
  cut = 0;

  /** Starts a record, or adds a line with a tag alone, a pointer or a word that is GEDCOM's own. */
  line(level: number, tag: string, value = ''): void {
    this.lines.push(value === '' ? `${level} ${tag}` : `${level} ${tag} ${value}`);
  }

  record(xref: string, tag: string): void {
    this.lines.push(`0 ${xref} ${tag}`);
  }

  /** A line of text, cut where it is longer than the tag allows. */
  short(level: number, tag: string, value: string, most: number): void {
    const text = oneLineOf(value);
    const kept = shorten(text, most);
    if (kept !== text) this.cut++;
    // Doubling each `@` can make a value that fits too long for the line.
    let written = kept;
    while (`${level} ${tag} ${escaped(written)}\n`.length > LONGEST) written = shorten(written, [...written].length - 1);
    if (written !== kept && kept === text) this.cut++;
    this.line(level, tag, escaped(written));
  }

  /** Text of any length, carried on in `CONT` for each line break and `CONC` where a line is too long. Each run of white space in a line is one space. */
  long(level: number, tag: string, value: string): void {
    clean(value)
      .split('\n')
      .forEach((line, i) => {
        const text = line.replace(/\s+/g, ' ').trimEnd();
        pieces(text, LONGEST - `${level + 1} CONC \n`.length).forEach((piece, j) => {
          if (j > 0) this.line(level + 1, 'CONC', piece);
          else if (i > 0) this.line(level + 1, 'CONT', piece);
          else this.line(level, tag, piece);
        });
      });
  }

  text(): string {
    return `${this.lines.join('\n')}\n`;
  }
}

/** The text with each `@` doubled, in pieces of at most `most` characters. None ends in a space, which a reader may take off, and one starts with a space only where there is no word to break. */
function pieces(text: string, most: number): string[] {
  const out: string[] = [];
  const units = Array.from(text, escaped);
  let start = 0;
  while (start < units.length) {
    let end = start;
    let length = 0;
    while (end < units.length && length + units[end]!.length <= most) length += units[end++]!.length;
    if (end < units.length) {
      const inWord = (at: number) => units[at - 1] !== ' ' && units[at] !== ' ';
      let at = end;
      while (at > end - 60 && at > start + 1 && !inWord(at)) at--;
      if (!inWord(at)) for (at = end; at > start + 1 && units[at - 1] === ' '; ) at--;
      end = at;
    }
    out.push(units.slice(start, end).join(''));
    start = end;
  }
  return out.length > 0 ? out : [''];
}
