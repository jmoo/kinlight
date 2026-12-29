import { constants } from 'node:fs';
import { access, lstat, open, readFile, readdir, realpath, rename, rm } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import { Id, ID_MAX, lifeStatus, OWN_KEY_PREFIX, SOURCE_FORMAT_VERSION, SourceConstellation, SourceLiving, SourcePerson, type PublishLevel } from '@kinlight/schema';
import { isAlias, isMap, isScalar, isSeq, Lexer, LineCounter, parse, parseDocument, visit, type Document, type Node, type Pair, type YAMLMap } from 'yaml';
import { Diagnostics, oneLine, plural } from './compile/diagnostics.js';
import { findInside, isLink } from './compile/paths.js';
import { FAMILY_FILE, PEOPLE_DIR, PLACES_FILE, TAGS_FILE, type PersonSource } from './compile/read.js';
import { withoutOwnKeys } from './compile/schema-check.js';
import { seatsOf } from './compile/validate.js';
import { isTooDeep, parseYaml, splitFrontMatter, TOO_DEEP, type YamlFile } from './compile/yaml.js';
import { convertFamily, convertPerson, convertPlaces, difference, newDate } from './migrate-values.js';

/** One change to a file, at the line it was found on. */
export interface Change {
  file: string;
  line: number;
  text: string;
}

/** Something a migration cannot decide, with every spot it applies to. */
export interface Question {
  /** What is asked, and how to answer it. */
  ask: string;
  /** Each as `file:line: what`, or the file alone. */
  spots: string[];
}

export interface Migration {
  /** In file order; empty when the folder is already current. */
  changes: Change[];
  questions: Question[];
  /** An earlier run was stopped while it was replacing files. */
  resumed: boolean;
  /**
   * Replaces the changed files, each whole or not at all, `kinlight.yaml` last. Returns the
   * questions with the lines they are on afterward. Throws `PartlyWritten` when it had to stop
   * part-way, and `MigrateError` when nothing was changed.
   */
  write(): Promise<Question[]>;
}

/** The folder cannot be migrated, for the reason in the message: a sentence on one line, or one line for each file. */
export class MigrateError extends Error {}

/** Some files were replaced and some were not. Migrating the folder again finishes the job. */
export class PartlyWritten extends MigrateError {
  constructor(
    message: string,
    readonly questions: Question[],
  ) {
    super(message);
  }
}

/** A spot as text, given the files that have been written: its line may differ before and after. */
type Spot = (written: ReadonlySet<string>) => string;

interface Edit {
  start: number;
  end: number;
  text: string;
}

type Ranged = Node & { range: [number, number, number] };

const NOTHING_CHANGED = 'so nothing was changed';

const strings = (node: unknown): string | undefined => (isScalar(node) && (typeof node.value === 'string' || typeof node.value === 'number') ? String(node.value) : undefined);

/** An id as YAML text that reads back as text: `1900` needs quotes, `marsh` does not. */
const idText = (id: string): string => (/^[\w-]+$/.test(id) && parse(id, { version: '1.2', schema: 'core' }) === id ? id : JSON.stringify(id));

/** Every comment in a YAML text, with where it starts. */
function commentsIn(yaml: string): { text: string; at: number }[] {
  const out: { text: string; at: number }[] = [];
  let at = 0;
  let scalar = false;
  for (const token of new Lexer().lex(yaml)) {
    // The lexer marks the start of a document, of a scalar, and an error with one control character that is not in the text.
    if (token === '\u0002' || token === '\u0018' || token === '\u001f') {
      scalar = token === '\u001f';
      continue;
    }
    if (!scalar && token.startsWith('#')) out.push({ text: token.trimEnd(), at });
    scalar = false;
    at += token.length;
  }
  return out;
}

/** One YAML text being edited in place: a whole file, or a person's front matter. */
class Draft {
  readonly doc: Document;
  private readonly edits: Edit[] = [];
  readonly changes: Change[] = [];
  private readonly lines = new LineCounter();
  private readonly eol: string;
  private readonly yaml: string;
  /** Where the YAML begins in `raw`. */
  private readonly start: number;

  constructor(
    readonly file: string,
    private readonly raw: string,
    private readonly kind: 'yaml' | 'person' = 'yaml',
  ) {
    const { start, end } = kind === 'person' ? frontMatter(file, raw) : { start: 0, end: raw.length };
    this.start = start;
    this.yaml = raw.slice(start, end);
    const odd = raw.slice(0, end).search(/\r(?!\n)/);
    if (odd >= 0) throw new MigrateError(`${file}:${raw.slice(0, odd).split('\n').length}: ${ODD_LINES}`);
    this.eol = raw.includes('\r\n') ? '\r\n' : '\n';
    this.lines.addNewLine(0);
    for (let i = raw.indexOf('\n'); i >= 0; i = raw.indexOf('\n', i + 1)) this.lines.addNewLine(i + 1);
    this.doc = parseDocument(this.yaml, { version: '1.2', schema: 'core', prettyErrors: false, uniqueKeys: true });
    const error = this.doc.errors.find(isTooDeep) ?? this.doc.errors[0];
    if (error && isTooDeep(error)) throw new MigrateError(`${file}:${this.lineAt(error.pos[0])}: ${TOO_DEEP} Nothing was changed.`);
    if (error) throw new MigrateError(`${file}:${this.lineAt(error.pos[0])}: this is not valid YAML, ${NOTHING_CHANGED}. Correct it and run the command again.`);
    const { contents } = this.doc;
    const empty = contents === null || (isScalar(contents) && contents.value === null);
    if (!isMap(contents) && !(empty && kind === 'yaml')) throw new MigrateError(`${file}:${contents ? this.lineOf(contents) : 1}: this should be a set of keys, such as \`name: …\`, ${NOTHING_CHANGED}. Correct it and run the command again.`);
  }

  private lineAt(offset: number): number {
    return this.lines.linePos(offset + this.start).line;
  }

  lineOf(node: unknown): number {
    return this.lineAt((node as Ranged).range[0]);
  }

  /** `file:line: what`. */
  spot(node: unknown, what: string): Spot {
    const [at] = (node as Ranged).range;
    return (written) => `${this.file}:${written.has(this.file) ? this.lineAfter(at) : this.lineAt(at)}: ${what}`;
  }

  /** The node an alias stands for, or the node itself. */
  real(node: unknown): unknown {
    return isAlias(node) ? node.resolve(this.doc) : node;
  }

  pair(map: unknown, key: string): Pair | undefined {
    const real = this.real(map);
    return isMap(real) ? real.items.find((item) => strings(item.key) === key) : undefined;
  }

  value(map: unknown, key: string): unknown {
    return this.real(this.pair(map, key)?.value);
  }

  items(map: unknown, key: string): unknown[] {
    const list = this.value(map, key);
    return isSeq(list) ? list.items.map((item) => this.real(item)) : [];
  }

  private source(node: unknown): string {
    return this.yaml.slice(...this.span(node));
  }

  /** False when the same edit was made before, as it is for something an alias repeats. */
  private add(start: number, end: number, text: string): boolean {
    if (this.edits.some((e) => e.start === start && e.end === end && e.text === text)) return false;
    this.edits.push({ start, end, text });
    return true;
  }

  private edit(at: number, start: number, end: number, text: string, says: string): void {
    if (this.add(start, end, text)) this.changes.push({ file: this.file, line: this.lineAt(at), text: says });
  }

  replace(node: unknown, text: string, says?: string): void {
    const [start, end] = this.span(node);
    this.edit(start, start, end, text, says ?? `\`${this.source(node)}\` becomes \`${text}\``);
  }

  /** Writes `text` in place of the whole entry for `key`. */
  replaceEntry(map: unknown, key: string, text: string): void {
    const [start, end] = this.entry(this.pair(map, key)!);
    this.edit(start, start, end, text, `\`${this.yaml.slice(start, end)}\` becomes \`${text}\``);
  }

  rename(map: unknown, from: string, to: string): void {
    const pair = this.pair(map, from);
    if (!pair || this.pair(map, to)) return;
    // In a flow map `"place":x` needs no space after the colon, but `place:x` is one word.
    const quote = { QUOTE_DOUBLE: '"', QUOTE_SINGLE: "'" }[(pair.key as { type?: string }).type ?? ''] ?? '';
    this.replace(pair.key, `${quote}${to}${quote}`);
  }

  private column(offset: number): number {
    return offset - (this.yaml.lastIndexOf('\n', offset - 1) + 1);
  }

  /** The end of the line `offset` is on, before its line break. */
  private lineEnd(offset: number): number {
    const at = this.yaml.indexOf('\n', offset);
    if (at < 0) return this.yaml.length;
    return this.yaml[at - 1] === '\r' ? at - 1 : at;
  }

  /** Writes `text`, such as `kind: married`, into a map after the entry for `key`. */
  addAfter(map: YAMLMap, key: string, text: string): void {
    const pair = this.pair(map, key)!;
    const [start, end] = this.entry(pair);
    const says = key === 'kind' ? `\`${text}\` is added after it` : `\`${text}\` is added to ${strings(pair.value)}`;
    if (map.flow) this.edit(start, end, end, `, ${text}`, says);
    else {
      const first = (map.items[0]!.key as Ranged).range[0];
      const at = this.lineEnd(end);
      this.edit(start, at, at, `${this.eol}${' '.repeat(this.column(first))}${text}`, says);
    }
  }

  /** The end of the spaces, and of the comments with `comments`, that start at `offset`. */
  private skip(offset: number, comments: boolean): number {
    const gap = comments ? /(?:\s+(?:#.*)?)*/y : /[ \t]*/y;
    gap.lastIndex = offset;
    return offset + gap.exec(this.yaml)![0].length;
  }

  /** Takes an entry out of a map written over several lines, leaving any comment on its line. */
  private cut(pair: Pair, says: string): void {
    const [start, end] = this.entry(pair);
    const rest = this.skip(end, false);
    const lineEnd = this.lineEnd(end);
    if (rest < lineEnd) this.edit(start, start, rest, '', says);
    else this.edit(start, start - this.column(start), Math.min(this.yaml.length, this.yaml.indexOf('\n', lineEnd) + 1 || this.yaml.length), '', says);
  }

  /** Takes the entry for `key` out of a map, leaving the comments around it. */
  remove(map: unknown, key: string): void {
    const real = this.real(map) as YAMLMap;
    const pair = this.pair(real, key)!;
    const says = `\`${key}: ${this.source(pair.value)}\` is removed`;
    if (!real.flow) {
      this.cut(pair, says);
      return;
    }
    const at = real.items.indexOf(pair);
    const [start, end] = this.entry(pair);
    const comma = this.skip(end, true);
    const after = this.yaml[comma] === ',' ? comma + 1 : undefined;
    const next = real.items[at + 1];
    const before = real.items[at - 1];
    const plainTo = (from: number, to: number) => !this.yaml.slice(from, to).includes('#');
    if (next && plainTo(end, this.entry(next)[0])) this.edit(start, start, this.entry(next)[0], '', says);
    else if (!next && before && plainTo(this.entry(before)[1], start)) this.edit(start, this.entry(before)[1], end, '', says);
    else {
      const space = /[\s]/.test(this.yaml[start - 1] ?? '') ? '' : ' ';
      if (after !== undefined && plainTo(end, after)) this.edit(start, start, this.skip(after, false), space, says);
      else {
        this.edit(start, start, this.skip(end, false), space, says);
        if (after !== undefined) this.add(comma, after, '');
      }
    }
  }

  /** Folds `backdrop` and `backdrop_credit` into one `backdrop` with a `file` and a `credit`. */
  foldBackdrop(place: unknown): void {
    const map = this.real(place) as YAMLMap;
    const picture = this.pair(map, 'backdrop')!;
    const credit = this.pair(map, 'backdrop_credit')!;
    const says = '`backdrop` takes in `backdrop_credit`, as its `file` and `credit`';
    if (map.flow) {
      this.edit((picture.key as Ranged).range[0], ...this.span(picture.value), `{ file: ${this.source(picture.value)}, credit: ${this.source(credit.value)} }`, says);
      this.remove(map, 'backdrop_credit');
      return;
    }
    const indent = this.column((picture.key as Ranged).range[0]) + 2;
    const line = `${this.eol}${' '.repeat(indent)}`;
    const deeper = (text: string) => text.trimEnd().replace(/\n(?=[^\r\n])/g, '\n  ');
    const [from, to] = this.span(picture.value);
    this.edit((picture.key as Ranged).range[0], from, to, `${line}file: ${deeper(this.source(picture.value))}`, says);
    this.add(this.lineEnd(to), this.lineEnd(to), `${line}credit: ${deeper(this.source(credit.value))}`);
    // A plain value is written after `backdrop: `; the space would be left at the end of the line.
    const gap = this.yaml.slice(0, from).match(/ +$/)?.[0].length ?? 0;
    if (gap) this.add(from - gap, from, '');
    this.cut(credit, '`backdrop_credit` is removed');
  }

  /** Where a node is written, without the line break a block of text ends with. */
  private span(node: unknown): [number, number] {
    const [start, end] = (node as Ranged).range;
    return [start, start + this.yaml.slice(start, end).trimEnd().length];
  }

  /** Where an entry of a map is written, from its key to the end of its value. */
  private entry({ key, value }: Pair): [number, number] {
    const [start, end] = this.span(key);
    return [start, value ? this.span(value)[1] : end];
  }

  /** Turns a map of id to entry into a list of entries that each hold their `id`. */
  listById(node: unknown): void {
    const map = this.real(node) as YAMLMap;
    if (map.flow) {
      const [start, end] = this.span(map);
      this.add(start, start + 1, '[');
      this.add(end - 1, end, ']');
    }
    for (const { key, value } of map.items) {
      const id = strings(key)!;
      const entry = this.real(value);
      const [start] = this.span(key);
      const says = `constellation \`${id}\` becomes a list entry with \`id: ${id}\``;
      if (!isMap(entry) || entry.items.length === 0) continue;
      const dash = map.flow ? '' : '- ';
      const colon = this.yaml.indexOf(':', this.span(key)[1]);
      if (entry.flow) {
        this.edit(start, start, this.span(entry)[0] + 1, `${dash}{ id: ${idText(id)},`, says);
        continue;
      }
      const child = this.column((entry.items[0]!.key as Ranged).range[0]);
      const room = child - this.column(start);
      const opening = room >= 2 ? `-${' '.repeat(room - 1)}` : `-${this.eol}${' '.repeat(child)}`;
      this.edit(start, start, colon + 1, `${opening}id: ${idText(id)}`, says);
    }
  }

  private ordered(): Edit[] {
    return this.edits.map((edit, i) => ({ edit, i })).sort((x, y) => x.edit.start - y.edit.start || x.edit.end - y.edit.end || x.i - y.i).map(({ edit }) => edit);
  }

  /** The file's line, once written, of what is at `offset` now. */
  private lineAfter(offset: number): number {
    let line = this.lineAt(offset);
    const breaks = (text: string) => text.split('\n').length - 1;
    for (const { start, end, text } of this.edits) if (start < offset && end <= offset) line += breaks(text) - breaks(this.yaml.slice(start, end));
    return line;
  }

  /** The line now of what is on `line` once written. */
  private lineBefore(line: number): number {
    const text = this.edited();
    let at = 0;
    for (let i = 1; i < line; i++) at = text.indexOf('\n', at) + 1 || text.length;
    let offset = at - this.start;
    for (const edit of this.ordered()) {
      if (offset < edit.start) break;
      if (offset < edit.start + edit.text.length) return this.lineAt(edit.start);
      offset += edit.end - edit.start - edit.text.length;
    }
    return this.lineAt(Math.max(0, Math.min(offset, this.yaml.length)));
  }

  private edited(): string {
    let text = this.yaml;
    for (const edit of this.ordered().reverse()) text = text.slice(0, edit.start) + edit.text + text.slice(edit.end);
    return this.raw.slice(0, this.start) + text + this.raw.slice(this.start + this.yaml.length);
  }

  private refusal(line: number, why: string): MigrateError {
    return new MigrateError(`${this.file}:${line}: ${why}`);
  }

  /** Reads a whole file as the compiler does. */
  private read(text: string): { yaml: YamlFile | null; body: string; diagnostics: Diagnostics } {
    const diagnostics = new Diagnostics();
    if (this.kind === 'yaml') return { yaml: parseYaml(text, this.file, diagnostics), body: '', diagnostics };
    const parts = splitFrontMatter(text);
    return { yaml: parts && parseYaml(parts.yaml, this.file, diagnostics, parts.yamlLine), body: parts?.body ?? '', diagnostics };
  }

  /** The line of the first alias whose anchor `text` does not hold, or of the first alias. */
  private aliasLine(text: string): number {
    const aliases: { source: string }[] = [];
    visit(this.doc, { Alias: (_, node) => void aliases.push(node) });
    const lost = aliases.find(({ source }) => !text.includes(`&${source}`)) ?? aliases[0];
    return lost ? this.lineOf(lost) : 1;
  }

  /** Why an entry could not be changed, and what the owner can do about it. */
  private advice(): string {
    let shared = false;
    visit(this.doc, { Node: (_, node) => void (shared ||= isAlias(node) || 'anchor' in node && node.anchor !== undefined) });
    return shared
      ? `this cannot be changed safely in a file that uses YAML anchors and aliases (\`&name\` and \`*name\`), ${NOTHING_CHANGED}. Write each value out in full, without them, and run the command again.`
      : `this is written in a way this command cannot change safely, ${NOTHING_CHANGED}. Write it in the usual way, as \`key: value\` on one line, or make the change by hand from the guide's page on upgrading, and run the command again.`;
  }

  /**
   * The whole file with every edit made. Throws `MigrateError` unless it reads as `convert` makes of
   * the old values, with the same story and every comment.
   */
  result(convert: (value: unknown) => unknown): string {
    const text = this.edited();
    let before: unknown;
    try {
      before = this.doc.toJS();
    } catch {
      throw this.refusal(this.aliasLine(this.yaml), this.advice());
    }
    let now: ReturnType<Draft['read']>;
    try {
      now = this.read(text);
    } catch {
      throw this.refusal(this.aliasLine(text), this.advice());
    }
    const { yaml, body, diagnostics } = now;
    if (!yaml) throw this.refusal(this.lineBefore(diagnostics.list[0]?.line ?? 1), this.advice());
    const differs = difference(convert(before), yaml.value);
    if (differs) throw this.refusal(this.lineBefore(yaml.lineOf(differs) ?? 1), this.advice());
    if (body !== this.read(this.raw).body || !text.endsWith(this.raw.slice(this.start + this.yaml.length))) throw this.refusal(1, this.advice());

    const kept = commentsIn(text.slice(this.start, text.length - (this.raw.length - this.start - this.yaml.length))).map((c) => c.text);
    for (const comment of commentsIn(this.yaml)) {
      const at = kept.indexOf(comment.text);
      if (at < 0) throw this.refusal(this.lineAt(comment.at), `the comment \`${comment.text}\` would be lost, ${NOTHING_CHANGED}. Move it to a line of its own above the entry it is in, and run the command again.`);
      kept.splice(at, 1);
    }
    return text;
  }
}

const ODD_LINES = `the lines end in a way this command cannot edit safely (a carriage return alone, as old Macs wrote them), ${NOTHING_CHANGED}. Save the file with ordinary line endings (LF), and run the command again.`;

/** Where the YAML of a person's front matter lies in a file, by the compiler's rule. */
function frontMatter(file: string, raw: string): { start: number; end: number } {
  if (!splitFrontMatter(raw)) throw new MigrateError(`${file}:1: a person's file must start with front matter: a line \`---\`, the keys such as \`name:\`, then another \`---\`. This one does not, ${NOTHING_CHANGED}. Correct it, or move the file out of ${PEOPLE_DIR}/, and run the command again.`);
  const start = raw.indexOf('\n') + 1;
  for (let at = start; at > 0 && at < raw.length; at = raw.indexOf('\n', at) + 1) {
    const end = raw.indexOf('\n', at);
    if (/^(---|\.\.\.)\s*$/.test(raw.slice(at, end < 0 ? raw.length : end))) return { start, end: at };
  }
  throw new MigrateError(`${file}: ${ODD_LINES}`);
}

const REASONS: Record<string, string> = {
  EACCES: 'you do not have permission',
  EDQUOT: 'the disk is full',
  EFBIG: 'it is larger than this system allows',
  EISDIR: 'it is a folder',
  ENOENT: 'it does not exist',
  ENOSPC: 'the disk is full',
  ENOTDIR: 'it is not in a folder',
  EPERM: 'you do not have permission',
  EROFS: 'the disk is read-only',
};

/** Why a file could not be read or written, as the end of a sentence. */
export function reason(error: unknown): string {
  const { code, message } = error as NodeJS.ErrnoException;
  return REASONS[code ?? ''] ?? message;
}

/** What is at a path in the family folder, or null when nothing is. A symbolic link is followed only to somewhere else in the folder. */
async function entryAt(root: string, file: string): Promise<{ folder: boolean; plain: boolean } | null> {
  const found = await lstat(join(root, file)).catch((error: NodeJS.ErrnoException) => {
    if (error.code === 'ENOENT') return null;
    throw new MigrateError(`${file} could not be read, ${NOTHING_CHANGED}: ${reason(error)}.`);
  });
  if (found?.isSymbolicLink()) {
    for (const kind of ['file', 'folder'] as const) if ((await findInside(root, join(root, file), kind)).ok) return { folder: kind === 'folder', plain: kind === 'file' };
    throw new MigrateError(linked(file));
  }
  return found && { folder: found.isDirectory(), plain: found.isFile() };
}

const linked = (file: string) => `${file} is a symbolic link, and this command changes only files that are in the family folder itself, ${NOTHING_CHANGED}. Put the real file or folder there, and run the command again.`;

/** Refuses to change a file that is a symbolic link, or in a folder that is one. */
async function refuseLinked(root: string, file: string): Promise<void> {
  for (const path of [dirname(file), file]) if (path !== '.' && (await isLink(join(root, path)))) throw new MigrateError(linked(path));
}

/** A file's text, or null when it does not exist. Refuses anything but UTF-8, which could not be written back as it was. */
async function readText(root: string, file: string): Promise<string | null> {
  const found = await entryAt(root, file);
  if (!found) return null;
  if (!found.plain) throw new MigrateError(`${file} is not a file, ${NOTHING_CHANGED}.`);
  const bytes = await readFile(join(root, file)).catch((error: unknown) => {
    throw new MigrateError(`${file} could not be read, ${NOTHING_CHANGED}: ${reason(error)}.`);
  });
  const decode = (part: Uint8Array) => new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(part);
  try {
    return decode(bytes);
  } catch {
    let line = 1;
    for (let at = 0; at < bytes.length; line++) {
      const end = bytes.indexOf(0x0a, at);
      const next = end < 0 ? bytes.length : end + 1;
      try {
        decode(bytes.subarray(at, next));
      } catch {
        break;
      }
      at = next;
    }
    throw new MigrateError(`${file}:${line}: this is not UTF-8 text, and its accented letters would be lost, ${NOTHING_CHANGED}. Open the file in a text editor, save it as UTF-8, and run the command again.`);
  }
}

/** The files in `people/` that are people, in order. */
async function peopleFiles(root: string): Promise<string[]> {
  const found = await entryAt(root, PEOPLE_DIR);
  if (!found) return [];
  if (!found.folder) throw new MigrateError(`${PEOPLE_DIR} is not a folder, ${NOTHING_CHANGED}.`);
  const entries = await readdir(join(root, PEOPLE_DIR), { withFileTypes: true }).catch((error: unknown) => {
    throw new MigrateError(`${PEOPLE_DIR}/ could not be read, ${NOTHING_CHANGED}: ${reason(error)}.`);
  });
  return entries.filter((entry) => entry.name.endsWith('.md') && (entry.isFile() || entry.isSymbolicLink())).map((entry) => `${PEOPLE_DIR}/${entry.name}`).sort();
}

/** The new text of a file is written here first, beside it. */
const besideIt = (path: string) => join(dirname(path), `.${basename(path)}.kinlight-migrate`);

interface Ready {
  file: string;
  /** What the file held when it was read. */
  before: string;
  text: string;
}

/** Writes a file's new text beside it, safely on the disk and with the file's own permissions. */
async function stage(path: string, text: string): Promise<void> {
  await access(path, constants.W_OK);
  const { mode } = await lstat(path);
  await rm(besideIt(path), { force: true });
  const handle = await open(besideIt(path), 'wx', mode);
  try {
    await handle.writeFile(text);
    await handle.chmod(mode & 0o7777);
    await handle.sync();
  } finally {
    await handle.close();
  }
}

class ChangedMeanwhile extends Error {}

/** Replaces files in order, adding each to `written`. Nothing is replaced until every new text is on the disk. */
async function replaceAll(root: string, ready: readonly Ready[], written: Set<string>): Promise<void> {
  let current = '';
  try {
    for (const { file, text } of ready) {
      current = file;
      await stage(join(root, file), text);
    }
    for (const { file, before } of ready) {
      current = file;
      if (!(await readFile(join(root, file))).equals(Buffer.from(before))) throw new ChangedMeanwhile();
      await rename(besideIt(join(root, file)), join(root, file));
      written.add(file);
    }
  } catch (error) {
    for (const { file } of ready) await rm(besideIt(join(root, file)), { force: true }).catch(() => {});
    throw new MigrateError(
      oneLine(error instanceof ChangedMeanwhile ? `${current} was saved by something else while this command was running, and is left as it was saved.` : `${current} could not be written: ${reason(error)}.`),
    );
  }
}

/** What is published of someone at each level below `full`, in the words of the question about them. */
const SHOWN: Record<Exclude<PublishLevel, 'full'>, string> = {
  'name-only': 'their names and their place in the tree',
  tree: 'their names and their place in the tree, with partners from the past,',
  tagline: 'their names, their taglines and their place in the tree, with partners from the past,',
};

/** The spots to ask about, by kind. */
class Asked {
  unmarked: Spot[] = [];
  former: Spot[] = [];
  published: Spot[] = [];
  couples: Spot[] = [];
  moved: Spot[] = [];
  refused: Spot[] = [];
  other: Spot[] = [];

  /** `show` is the family's setting for the living. */
  constructor(private readonly show: PublishLevel) {}

  questions(written: ReadonlySet<string>): Question[] {
    const all: { ask: string; spots: Spot[] }[] = [
      ...(this.show === 'full'
        ? []
        : [
            {
              ask: `Nothing says whether these people are living, so only ${SHOWN[this.show]} will be shown. For anyone who has died, write \`living: false\`, or a \`died\` date as near as you know it, even \`died: before 1950\`. For anyone alive, write \`living: true\`.`,
              spots: this.unmarked,
            },
          ]),
      {
        ask: 'These ties were `former`, which did not say how they ended. They are now `ended: unknown`. Where you know, write `divorce`, `annulment`, `separation` or `death` instead.',
        spots: this.former,
      },
      {
        ask: 'These links are `published`, which used to cover two things. It now means that a published history or obituary states the link. Where you worked it out from records instead, write `inferred`.',
        spots: this.published,
      },
      {
        ask: 'These couples were shown as married only because they have a child together. They are now shown as the parents of their children and nothing more. Where you know they married, add a `partners` entry with `kind: married` to either file.',
        spots: this.couples,
      },
      {
        ask: 'A constellation offers these people in its `start`, but they no longer belong to it, and the folder will not build until they do. What joined them to it is a marriage that has ended, which is left out for someone who is living or not marked. Say first who is living, above. For anyone `kinlight check` still names, take them out of the `start`, which says nothing about them. Or write `constellation:` and the id of the constellation in their file, which is published: it seats them there for every visitor, and can give away the marriage that is left out.',
        spots: this.moved,
      },
      {
        ask: 'These people had `consent: false`, which had no effect and is removed. If one of them wants to be held back, write `publish: name-only` in their file. It holds for that person whatever the family\'s setting is, now or later.',
        spots: this.refused,
      },
      { ask: 'These need a change this command cannot make.', spots: this.other },
    ];
    return all.filter((q) => q.spots.length > 0).map(({ ask, spots }) => ({ ask, spots: spots.map((spot) => spot(written)) }));
  }
}

function migrateDate(draft: Draft, map: unknown, key: string, asked: Asked): string | undefined {
  const node = draft.value(map, key);
  const written = strings(node);
  if (written === undefined) return undefined;
  const date = newDate(written);
  if (date === null) {
    asked.other.push(draft.spot(node, `\`${key}: ${written}\` is not a date. It may name a day that does not exist.${/^\D*(?:\d{1,2}|\d{5,})(?:\D|$)/.test(written) ? ' A year has four digits.' : ''}`));
    return undefined;
  }
  if (date !== written) draft.replace(node, /^\d/.test(date) ? `"${date}"` : date);
  return date;
}

function migrateMedia(draft: Draft, map: unknown): void {
  for (const entry of draft.items(map, 'media')) draft.rename(entry, 'link', 'url');
}

interface Migrated {
  id: string;
  father?: string;
  mother?: string;
  partners: string[];
}

function migratePerson(draft: Draft, id: string, asked: Asked, living: SourceLiving, now: Date): Migrated {
  const root = draft.doc.contents;
  const born = migrateDate(draft, root, 'born', asked);
  const died = migrateDate(draft, root, 'died', asked);
  const out: Migrated = { id, partners: [] };

  for (const slot of ['father', 'mother'] as const) {
    const ref = draft.value(root, slot);
    const parent = strings(ref) ?? strings(draft.value(ref, 'id'));
    if (parent !== undefined) out[slot] = parent;
    const grade = draft.value(ref, 'evidence');
    if (strings(grade) === 'published') asked.published.push(draft.spot(grade, `${slot}, ${parent}`));
  }

  for (const ref of draft.items(root, 'partners')) {
    const bare = strings(ref);
    if (bare !== undefined) {
      out.partners.push(bare);
      draft.replace(ref, `{ id: ${idText(bare)}, kind: married }`);
      continue;
    }
    if (!isMap(ref)) continue;
    const other = strings(draft.value(ref, 'id'));
    if (other === undefined) continue;
    out.partners.push(other);
    const kind = draft.value(ref, 'kind');
    if (kind === undefined) draft.addAfter(ref, 'id', 'kind: married');
    if (strings(kind) === 'former') {
      draft.replace(kind, 'married');
      draft.addAfter(ref, 'kind', 'ended: unknown');
      asked.former.push(draft.spot(kind, `${id} and ${other}`));
    }
    // Only an earlier run that was stopped can have written this in a folder that is still in the old format.
    const ended = draft.value(ref, 'ended');
    if (strings(ended) === 'unknown') asked.former.push(draft.spot(ended, `${id} and ${other}`));
    migrateDate(draft, ref, 'from', asked);
    migrateDate(draft, ref, 'to', asked);
  }

  for (const ref of draft.items(root, 'raised_by')) {
    const bare = strings(ref);
    if (bare !== undefined) draft.replace(ref, `{ id: ${idText(bare)}, kind: guardian }`);
    if (!isMap(ref) || strings(draft.value(ref, 'id')) === undefined) continue;
    if (!draft.pair(ref, 'kind')) draft.addAfter(ref, 'id', 'kind: guardian');
    migrateDate(draft, ref, 'from', asked);
    migrateDate(draft, ref, 'to', asked);
  }

  for (const ref of draft.items(root, 'places')) draft.rename(ref, 'place', 'id');
  migrateMedia(draft, root);
  draft.rename(root, 'evidence', 'evidence_note');

  const flag = (key: string) => (draft.value(root, key) as { value?: unknown } | undefined)?.value;
  const consent = flag('consent');
  if (consent === true) draft.replaceEntry(root, 'consent', 'publish: full');
  else if (consent === false) {
    draft.remove(root, 'consent');
    asked.refused.push(() => draft.file);
  } else if (draft.pair(root, 'consent')) {
    asked.other.push(draft.spot(draft.pair(root, 'consent')!.key, '`consent` is neither `true` nor `false`. Write `publish: full` if this person agreed to a full entry, or remove it.'));
  }

  const said = flag('living');
  const status = lifeStatus({ living: typeof said === 'boolean' ? said : undefined, born, died }, living.presumed_dead_after, now);
  if (status === 'unmarked' && consent !== true && flag('publish') !== 'full') asked.unmarked.push(() => draft.file);
  return out;
}

/** `people` are the ids people have, which no place can share. */
function migratePlaces(draft: Draft, asked: Asked, people: ReadonlySet<string>): void {
  const root = draft.doc.contents;
  if (!isMap(root)) return;
  for (const item of root.items) {
    const id = strings(item.key);
    const place = draft.real(item.value);
    if (id === undefined || !isMap(place)) continue;
    if (people.has(id)) asked.other.push(draft.spot(item.key, `\`${id}\` is also a person, and one id can no longer name both. Rename one of them.`));
    if (id.length > ID_MAX) asked.other.push(draft.spot(item.key, tooLong(id)));
    if (id.startsWith(OWN_KEY_PREFIX)) asked.other.push(draft.spot(item.key, `the place \`${id}\` needs another id: a key that begins with \`${OWN_KEY_PREFIX}\` is now ignored.`));
    if (draft.pair(place, 'name') && !draft.pair(place, 'kind')) draft.addAfter(place, 'name', 'kind: town');
    if (draft.pair(place, 'backdrop_credit')) {
      if (strings(draft.value(place, 'backdrop')) !== undefined) draft.foldBackdrop(place);
      else draft.rename(place, 'backdrop_credit', `${OWN_KEY_PREFIX}backdrop_credit`);
    }
    for (const map of draft.items(place, 'maps')) draft.rename(map, 'image', 'file');
    migrateMedia(draft, place);
  }
}

const tooLong = (id: string) => `\`${id}\` is longer than the ${ID_MAX} characters an id can now have. Shorten it.`;

/** Couples with a child in common and no tie written between them, each with one of their children. */
function impliedCouples(people: readonly Migrated[]): string[] {
  const key = (a: string, b: string) => [a, b].sort().join(' and ');
  const tied = new Set(people.flatMap((p) => p.partners.map((other) => key(p.id, other))));
  const known = new Set(people.map((p) => p.id));
  const out = new Map<string, string>();
  for (const { id, father, mother } of people) {
    if (father === undefined || mother === undefined || father === mother || !known.has(father) || !known.has(mother)) continue;
    const couple = key(father, mother);
    if (!tied.has(couple) && !out.has(couple)) out.set(couple, `${couple}, parents of ${id}`);
  }
  return [...out.values()].sort();
}

/** A person as they will be read, or without `data` when their file has mistakes a build would report. */
interface ReadPerson extends Pick<PersonSource, 'id' | 'file' | 'yaml'> {
  data: SourcePerson | undefined;
}

const NO_LINES: YamlFile = { value: null, lineOf: () => undefined, isBlock: () => false };

/** Whoever a constellation's `start` names and a build would seat in another, though their own file names none. None when a mistake elsewhere leaves that unknown. */
function movedFromStart(family: Draft, node: unknown, converted: unknown, sources: ReadonlyMap<string, ReadPerson>, living: SourceLiving, now: Date): Spot[] {
  const constellations = SourceConstellation.array().safeParse(withoutOwnKeys((converted as { constellations?: unknown }).constellations));
  const people = new Map([...sources].flatMap(([id, { data, ...person }]) => (data ? [[id, { ...person, data }] as const] : [])));
  if (!constellations.success || people.size < sources.size) return [];
  const seats = seatsOf(people, constellations.data, living, now);
  return constellations.data.flatMap(({ id }) =>
    family.items(family.value(node, id), 'start').flatMap((entry) => {
      const person = strings(entry) ?? '';
      const seat = seats.get(person);
      return seat === undefined || seat === id || people.get(person)?.data.constellation !== undefined ? [] : [family.spot(entry, `${person}, in the \`start\` of \`${id}\`, now belongs to \`${seat}\``)];
    }),
  );
}

/**
 * Works out how to bring a family folder up to the current source format, changing nothing until
 * `write` is called. Throws `MigrateError` when the folder is not one it can bring up to date.
 */
export async function planMigration(dir: string, now: Date): Promise<Migration> {
  const root = await realpath(dir).catch((error: NodeJS.ErrnoException) => {
    throw new MigrateError(error.code === 'ENOENT' ? `${dir} does not exist.` : `${dir} could not be opened: ${reason(error)}.`);
  });
  const familyText = await readText(root, FAMILY_FILE);
  if (familyText === null) throw new MigrateError(`${dir} has no ${FAMILY_FILE}, so it is not a Kinlight family.`);
  const family = new Draft(FAMILY_FILE, familyText);
  const top = family.doc.contents;
  const version = (family.value(top, 'kinlight') as { value?: unknown } | undefined)?.value;
  if (version === SOURCE_FORMAT_VERSION) return { changes: [], questions: [], resumed: false, write: async () => [] };
  if (typeof version === 'number' && version > SOURCE_FORMAT_VERSION) {
    throw new MigrateError(`this family is written in source format version ${version}, and this kinlight reads version ${SOURCE_FORMAT_VERSION}. Use the kinlight that matches the folder.`);
  }
  if (version !== 1) throw new MigrateError(`${FAMILY_FILE} does not begin with \`kinlight: 1\`, so this command does not know how to bring the folder up to date.`);

  const policy = family.value(top, 'living');
  const show = strings(policy) === 'brief' ? 'tagline' : strings(policy);
  const settings = SourceLiving.safeParse(show === undefined ? {} : { show });
  const living = settings.success ? settings.data : SourceLiving.parse({});

  const asked = new Asked(living.show);
  const drafts: Draft[] = [];
  const ready: Ready[] = [];
  const refusals: string[] = [];
  /** Does the work on one file, keeping a refusal so that every file that needs a hand is named at once. */
  const attempt = async (file: string, work: () => Promise<void> | void): Promise<void> => {
    try {
      await work();
    } catch (error) {
      refusals.push(error instanceof MigrateError ? error.message : `${file}: this file is written in a way this command cannot change safely, ${NOTHING_CHANGED}. Change it by hand from the guide's page on upgrading, and run the command again.`);
    }
  };
  const finish = async (draft: Draft, before: string, convert: (value: unknown) => unknown): Promise<void> => {
    const text = draft.result(convert);
    if (draft.changes.length > 0) await refuseLinked(root, draft.file);
    drafts.push(draft);
    if (draft.changes.length > 0) ready.push({ file: draft.file, before, text });
  };

  const people: Migrated[] = [];
  const sources = new Map<string, ReadPerson>();
  let names: string[] = [];
  await attempt(PEOPLE_DIR, async () => {
    names = await peopleFiles(root);
  });
  for (const file of names) {
    await attempt(file, async () => {
      if (await isLink(join(root, file))) throw new MigrateError(linked(file));
      const text = (await readText(root, file)) ?? '';
      const draft = new Draft(file, text, 'person');
      const id = basename(file, '.md');
      people.push(migratePerson(draft, id, asked, living, now));
      if (!Id.safeParse(id).success) asked.other.push(() => `${file}: the name cannot be an id. An id is lowercase letters and digits joined by single hyphens, at most ${ID_MAX} characters and not beginning with \`${OWN_KEY_PREFIX}\`.`);
      await finish(draft, text, convertPerson);
      sources.set(id, { id, file, data: SourcePerson.safeParse(withoutOwnKeys(convertPerson(draft.doc.toJS()))).data, yaml: NO_LINES });
    });
  }
  await attempt(PLACES_FILE, async () => {
    const text = await readText(root, PLACES_FILE);
    if (text === null) return;
    const places = new Draft(PLACES_FILE, text);
    migratePlaces(places, asked, new Set(people.map((p) => p.id)));
    await finish(places, text, convertPlaces);
  });
  await attempt(TAGS_FILE, async () => {
    const text = await readText(root, TAGS_FILE);
    if (text === null) return;
    const tags = new Draft(TAGS_FILE, text);
    if (!isMap(tags.doc.contents)) return;
    for (const item of tags.doc.contents.items) {
      const id = strings(item.key) ?? '';
      if (id.startsWith(OWN_KEY_PREFIX)) asked.other.push(tags.spot(item.key, `the tag \`${id}\` needs another id: a key that begins with \`${OWN_KEY_PREFIX}\` is now ignored.`));
      if (id.length > ID_MAX) asked.other.push(tags.spot(item.key, tooLong(id)));
    }
  });
  asked.couples = impliedCouples(people).map((couple) => () => couple);

  // `kinlight.yaml` goes last: until its version changes, an interrupted run can be made again.
  await attempt(FAMILY_FILE, async () => {
    family.replaceEntry(top, 'kinlight', `kinlight: ${SOURCE_FORMAT_VERSION}`);
    if (show !== undefined) family.replace(policy, `{ show: ${show} }`);
    const constellations = family.value(top, 'constellations');
    const keys = isMap(constellations) ? constellations.items.map((item) => item.key) : [];
    for (const key of keys) {
      const id = strings(key) ?? '';
      if (id.length > ID_MAX) asked.other.push(family.spot(key, tooLong(id)));
      if (id.startsWith(OWN_KEY_PREFIX)) asked.other.push(family.spot(key, `the constellation \`${id}\` needs another id: one can no longer begin with \`${OWN_KEY_PREFIX}\`.`));
    }
    if (isMap(constellations)) family.listById(constellations);
    const convert = (value: unknown) => convertFamily(value, keys.map((key) => strings(key) ?? ''));
    await finish(family, familyText, convert);
    asked.moved = movedFromStart(family, constellations, convert(family.doc.toJS()), sources, living, now);
  });
  if (refusals.length > 0) throw new MigrateError([...new Set(refusals.map(oneLine))].join('\n'));

  return {
    changes: [family, ...drafts.filter((draft) => draft !== family)].flatMap((draft) => [...draft.changes].sort((x, y) => x.line - y.line)),
    questions: asked.questions(new Set()),
    resumed: (await lstat(besideIt(join(root, FAMILY_FILE))).catch(() => null)) !== null,
    write: async () => {
      const written = new Set<string>();
      try {
        await replaceAll(root, ready, written);
      } catch (error) {
        if (!(error instanceof MigrateError)) throw error;
        if (written.size === 0) throw new MigrateError(`${error.message} Nothing was changed.`);
        throw new PartlyWritten(`${error.message} ${plural(written.size, 'file')} of ${ready.length} had been brought up to date, and the rest are as they were. Put this right and run the command again to finish.`, asked.questions(written));
      }
      return asked.questions(written);
    },
  };
}
