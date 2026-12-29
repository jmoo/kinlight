import { readFile, stat } from 'node:fs/promises';

/** A GEDCOM file that cannot be read at all. The message is for the person who gave it. */
export class GedcomError extends Error {}

/** One GEDCOM line with the lines under it. */
export interface Line {
  /** Where it is in the file, counted from 1. */
  at: number;
  /** In capitals. */
  tag: string;
  /** What others call the record, such as `@I1@`. */
  xref?: string;
  /** The text, with `CONC` and `CONT` lines joined on and `@@` read as `@`. Empty for a pointer. */
  value: string;
  /** The `xref` the line points at. */
  pointer?: string;
  children: Line[];
}

export interface Skipped {
  at: number;
  why: string;
}

export interface Gedcom {
  /** 5 or 7: the major version, and 5 when the file does not say. */
  version: 5 | 7;
  /** Every line at level 0 after the header, but for the trailer. */
  records: Line[];
  /** The first lines passed over, at most `SKIPPED_KEPT` of them. */
  skipped: Skipped[];
  skippedCount: number;
  /** What a reader should know of how the file was read. */
  remarks: string[];
}

export const MOST_BYTES = 256 * 1024 * 1024;
const MOST_LINES = 5_000_000;
/** The deepest level the 5.5.1 grammar allows. */
const DEEPEST = 99;
const SKIPPED_KEPT = 200;

const AS_UTF8 = 'Export it again from your program, choosing UTF-8 as the character set.';

export async function readGedcomBytes(path: string): Promise<Buffer> {
  const found = await stat(path).catch(() => null);
  if (!found) throw new GedcomError(`${path} does not exist.`);
  if (!found.isFile()) throw new GedcomError(`${path} is not a file.`);
  if (found.size > MOST_BYTES) throw new GedcomError(`${path} is larger than ${MOST_BYTES / 1024 / 1024} MB, the most that can be imported.`);
  return readFile(path);
}

const WINDOWS_1252 = ['ANSI', 'WINDOWS-1252', 'CP1252'];

function decodeUtf8(bytes: Buffer): string | null {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return null;
  }
}

/** The header's lines as they stand, before its character set or version is known. */
function headerLines(start: string): string[] {
  const lines = start.split(/[\r\n]+/).filter((line) => line.trim() !== '');
  const next = lines.findIndex((line, i) => i > 0 && /^\s*0[ \t]/.test(line));
  return next < 0 ? lines : lines.slice(0, next);
}

const HEADER_BYTES = 64 * 1024;

/** The value of the header's `CHAR` line, in capitals, or undefined. */
function namedCharset(bytes: Buffer): string | undefined {
  const lines = headerLines(bytes.subarray(0, HEADER_BYTES).toString('latin1'));
  return lines.map((line) => /^\s*1[ \t]+CHAR[ \t]+(.*)$/i.exec(line)?.[1]?.trim().toUpperCase().replace(/^UTF8$/, 'UTF-8')).find((value) => value !== undefined);
}

/** The version of GEDCOM the header names. */
function namedVersion(text: string): string | undefined {
  const lines = headerLines(text.slice(0, HEADER_BYTES));
  const under = lines.slice(lines.findIndex((line) => /^\s*1[ \t]+GEDC\s*$/i.test(line)) + 1);
  const end = under.findIndex((line) => /^\s*1[ \t]/.test(line));
  return (end < 0 ? under : under.slice(0, end)).map((line) => /^\s*2[ \t]+VERS[ \t]+(.*)$/i.exec(line)?.[1]?.trim()).find((value) => value !== undefined);
}

function decode(bytes: Buffer, remarks: string[]): string {
  const wide = bytes[0] === 0xff && bytes[1] === 0xfe ? 'utf-16le' : bytes[0] === 0xfe && bytes[1] === 0xff ? 'utf-16be' : null;
  if (wide) return new TextDecoder(wide).decode(bytes);
  const marked = bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf;
  const charset = marked ? 'UTF-8' : namedCharset(bytes);
  if (charset !== undefined && WINDOWS_1252.includes(charset)) return new TextDecoder('windows-1252').decode(bytes);
  const ascii = bytes.every((byte) => byte < 0x80);
  if (ascii) return bytes.toString('latin1');

  const text = decodeUtf8(bytes);
  if (charset === 'UTF-8') {
    if (text !== null) return text;
    remarks.push('The file says it is UTF-8, and some of it is not. Each letter that could not be read is written �.');
    return new TextDecoder('utf-8').decode(bytes);
  }
  if (charset === undefined || charset === 'ASCII') {
    if (text !== null) return text;
    throw new GedcomError(`this file does not say which character set its accented letters are in. ${AS_UTF8}`);
  }
  if (charset === 'ANSEL') throw new GedcomError(`this file is in ANSEL, an old character set Kinlight does not read. ${AS_UTF8}`);
  throw new GedcomError(`this file is in the character set "${charset.slice(0, 40)}", which Kinlight does not read. ${AS_UTF8}`);
}

const LINE = /^\s*(\d{1,3})[ \t]+(?:(@[^@]+@)[ \t]+)?([A-Za-z0-9_]+)(?:[ \t](.*))?$/s;
const POINTER = /^@[^@#\s][^@]*@$/;

/** Each line of the text with its number, blank ones left out. */
function* linesOf(text: string): Generator<{ at: number; line: string }> {
  const ends = /\r\n|\n|\r/g;
  let start = 0;
  for (let at = 1; start <= text.length; at++) {
    const end = ends.exec(text);
    const line = text.slice(start, end?.index);
    if (line.trim() !== '') yield { at, line };
    if (!end) return;
    if (at > MOST_LINES) throw new GedcomError(`this file has more than ${MOST_LINES.toLocaleString('en-US')} lines, the most that can be imported.`);
    start = ends.lastIndex;
  }
}

/** Reads the bytes of a GEDCOM file. Throws `GedcomError` when they are not one; passes over a line that is not a GEDCOM line. */
export function parseGedcom(bytes: Buffer): Gedcom {
  const remarks: string[] = [];
  const text = decode(bytes, remarks).replace(/^\ufeff/, '');
  if (!/^\s*0[ \t]+HEAD[ \t]*(?:[\r\n]|$)/i.test(text)) throw new GedcomError('this is not a GEDCOM file: a GEDCOM file starts with the line `0 HEAD`.');

  const named = namedVersion(text);
  const version = named?.startsWith('7') ? 7 : 5;
  if (named === undefined) remarks.push('The file does not say which version of GEDCOM it is in. It was read as 5.5.1.');
  else if (!/^(?:5\.5|7)(?:\.|$)/.test(named)) remarks.push(`The file is in GEDCOM ${named.slice(0, 20)}, which Kinlight does not know. It was read as ${version === 7 ? '7.0' : '5.5.1'}, so check the result with care.`);
  const unescape = (value: string) => (version === 7 ? value.replace(/^@@/, '@') : value.replace(/@@/g, '@'));

  const roots: Line[] = [];
  const open: Line[] = [];
  const longer = new Map<Line, string[]>();
  const skipped: Skipped[] = [];
  let skippedCount = 0;
  const skip = (at: number, why: string) => {
    skippedCount++;
    if (skipped.length < SKIPPED_KEPT) skipped.push({ at, why });
  };

  for (const { at, line } of linesOf(text)) {
    const [, digits, xref, tag, written = ''] = LINE.exec(line) ?? [];
    if (digits === undefined) {
      const level = /^\s*(\d{1,2})[ \t]/.exec(line)?.[1];
      // Lines under a line that cannot be read must not be taken for part of the one before it.
      if (level !== undefined && Number(level) < open.length) open.length = Number(level);
      skip(at, 'it is not a GEDCOM line');
      continue;
    }
    const level = Number(digits);
    if (level > DEEPEST) {
      skip(at, `it is nested more than ${DEEPEST} deep`);
      continue;
    }
    if (level > open.length) {
      skip(at, 'the line it belongs to is missing');
      continue;
    }
    const parent = open[level - 1];
    open.length = level;
    const name = tag!.toUpperCase();
    if (parent && (name === 'CONC' || name === 'CONT')) {
      const parts = longer.get(parent) ?? longer.set(parent, [parent.value]).get(parent)!;
      parts.push(name === 'CONT' ? '\n' : '', unescape(written));
      continue;
    }
    const pointer = POINTER.exec(written.trim())?.[0];
    const node: Line = { at, tag: name, value: pointer === undefined ? unescape(written) : '', children: [] };
    if (xref !== undefined) node.xref = xref;
    if (pointer !== undefined) node.pointer = pointer;
    (parent ? parent.children : roots).push(node);
    open.push(node);
  }
  for (const [node, parts] of longer) node.value = parts.join('');

  if (roots.at(-1)?.tag !== 'TRLR') remarks.push('The file does not end with the line `0 TRLR`, so it may have been cut short.');
  return { version, records: roots.slice(1).filter((record) => record.tag !== 'TRLR'), skipped, skippedCount, remarks };
}

export const childrenOf = (line: Line, tag: string): Line[] => line.children.filter((child) => child.tag === tag);
export const childOf = (line: Line, tag: string): Line | undefined => line.children.find((child) => child.tag === tag);
