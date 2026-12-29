/** Text from a GEDCOM file without control characters, those that reorder the letters around them, and those that are no character at all. Line breaks stay; a tab is a space. */
export function clean(text: string): string {
  return text
    .replace(/\t/g, ' ')
    .replace(/[^\P{Cc}\n]|[\u200e\u200f\u202a-\u202e\u2066-\u2069\ufeff\ufdd0-\ufdef]|[\ufffe\uffff]|\p{Cs}/gu, '');
}

/** The text on one line, trimmed, with each run of white space made one space. Empty when nothing in it can be seen. */
export function oneLineOf(text: string): string {
  const line = clean(text).replace(/\s+/g, ' ').trim();
  return /[^\p{C}\p{Z}]/u.test(line) ? line : '';
}

/** At most `most` characters of `text`, with `…` where it was cut. */
export function shorten(text: string, most: number): string {
  const characters = [...text.slice(0, most * 2 + 2)];
  return characters.length > most ? `${characters.slice(0, most - 1).join('')}…` : text;
}

/** One line of plain text written so that Markdown reads it as that text and nothing else. */
export function escapeMarkdownLine(line: string): string {
  return line
    .replace(/[\\`*_[\]<]|&(?=[#a-z0-9])/gi, '\\$&')
    .replace(/^[#+\-=~>]/, '\\$&')
    .replace(/^(\d+)([.)])/, '$1\\$2');
}

/** Plain text as the Markdown of a story: its line breaks and blank lines kept, and nothing in it read as markup or a link. */
export function escapeStory(text: string): string {
  const lines = clean(text.replace(/[\u2028\u2029]/g, '\n'))
    .split('\n')
    .map((line) => escapeMarkdownLine(line.replace(/\s+/g, ' ').trim()));
  const kept = lines.filter((line, i) => line !== '' || (i > 0 && lines[i - 1] !== ''));
  return kept.join('\n').trim();
}

/** The text of a GEDCOM 7 note written in HTML, by the steps its specification gives for turning one into plain text. */
export function htmlToText(html: string): string {
  return html
    .replace(/\s+/g, ' ')
    .replace(/<\/?(?:p|br)(?:[\s/][^<>]*)?>/gi, '\n')
    .replace(/<[^<>]*>/g, '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');
}
