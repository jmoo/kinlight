import { LineCounter, isMap, isScalar, isSeq, parseDocument, visit, type Alias, type Document, type Node, type YAMLParseError } from 'yaml';
import type { Diagnostics } from './diagnostics.js';

export const TOO_DEEP = 'this is nested too deeply to read: lists or keys are written inside one another hundreds of times over. Take some of them out.';

export type PathSegment = string | number;

export interface YamlFile {
  value: unknown;
  /** The file line of the value at `path`, or of the nearest enclosing value that exists. */
  lineOf(path: readonly PathSegment[]): number | undefined;
  /** True when the value at `path` is a YAML block scalar (`|` or `>`), whose text starts on the next line. */
  isBlock(path: readonly PathSegment[]): boolean;
}

/** The YAML is written correctly and cannot be followed: an alias (`*name`) names nothing, there are too many, or they nest it too deeply. */
export class UnfollowableError extends Error {
  constructor(
    /** The file line to report it at. */
    readonly line: number,
    message: string,
  ) {
    super(message);
  }
}

/**
 * Parses YAML 1.2 (core schema: `no`, `on` and `yes` stay text; dates stay text).
 * `firstLine` is the file line the text starts on. Throws `UnfollowableError` when its aliases cannot be.
 */
export function parseYaml(
  text: string,
  file: string,
  diagnostics: Diagnostics,
  firstLine = 1,
): YamlFile | null {
  const counter = new LineCounter();
  const doc = parseDocument(text, { version: '1.2', schema: 'core', lineCounter: counter, prettyErrors: false, uniqueKeys: true });
  const lineAt = (offset: number) => counter.linePos(offset).line + firstLine - 1;
  const deep = doc.errors.find(isTooDeep);
  if (deep) {
    diagnostics.error(file, lineAt(deep.pos[0]), TOO_DEEP);
    return null;
  }
  if (doc.errors.length > 0) {
    for (const error of doc.errors) {
      diagnostics.error(file, lineAt(error.pos[0]), `this is not valid YAML: ${yamlReason(error.message)}`);
    }
    return null;
  }

  const walk = (path: readonly PathSegment[]): { node: Node | null; line: number | undefined } => {
    let node: unknown = doc.contents;
    let line: number | undefined = isNodeWithRange(node) ? lineAt(node.range[0]) : undefined;
    for (const segment of path) {
      if (isMap(node)) {
        const pair = node.items.find((item) => isScalar(item.key) && String(item.key.value) === String(segment));
        if (!pair) return { node: null, line };
        if (isNodeWithRange(pair.key)) line = lineAt(pair.key.range[0]);
        node = pair.value;
      } else if (isSeq(node) && typeof segment === 'number') {
        const item = node.items[segment];
        if (!item) return { node: null, line };
        node = item;
        if (isNodeWithRange(node)) line = lineAt(node.range[0]);
      } else {
        return { node: null, line };
      }
    }
    return { node: node as Node | null, line };
  };

  let value: unknown;
  try {
    value = doc.toJS();
    if (nestsBeyond(value, MOST_NESTED)) throw new UnfollowableError(firstLine, TOO_DEEP);
  } catch (error) {
    if (error instanceof RangeError) throw new UnfollowableError(firstLine, TOO_DEEP);
    if (!(error instanceof ReferenceError)) throw error;
    const stray = strayAlias(doc);
    throw stray
      ? new UnfollowableError(lineAt(stray.range![0]), `\`*${stray.source}\` repeats a value named \`&${stray.source}\`, and there is none above it. Write the value out instead, or put quotes around text that starts with \`*\`.`)
      : new UnfollowableError(firstLine, 'this YAML repeats itself with `&` and `*` more often than Kinlight will follow. Write the values out instead.');
  }

  return {
    value,
    lineOf: (path) => walk(path).line,
    isBlock: (path) => {
      const { node } = walk(path);
      return isScalar(node) && (node.type === 'BLOCK_LITERAL' || node.type === 'BLOCK_FOLDED');
    },
  };
}

/** The parser reports a file it ran out of room to follow as an error of this code. */
export const isTooDeep = (error: YAMLParseError): boolean => error.code === 'RESOURCE_EXHAUSTION';

/** Deeper than the parser itself follows; only aliases can nest a value further. */
const MOST_NESTED = 1000;

function nestsBeyond(value: unknown, most: number): boolean {
  const waiting = [{ value, depth: 0 }];
  for (let next = waiting.pop(); next; next = waiting.pop()) {
    if (typeof next.value !== 'object' || next.value === null) continue;
    if (next.depth >= most) return true;
    for (const inner of Object.values(next.value)) waiting.push({ value: inner, depth: next.depth + 1 });
  }
  return false;
}

/** The first alias that names no anchor before it. */
function strayAlias(doc: Document.Parsed): Alias | undefined {
  const anchors = new Set<string>();
  let stray: Alias | undefined;
  visit(doc, {
    Alias(_key, alias) {
      if (anchors.has(alias.source)) return undefined;
      stray = alias;
      return visit.BREAK;
    },
    Value(_key, node) {
      if (node.anchor) anchors.add(node.anchor);
    },
  });
  return stray;
}

function isNodeWithRange(node: unknown): node is { range: [number, number, number] } {
  return typeof node === 'object' && node !== null && Array.isArray((node as { range?: unknown }).range);
}

function yamlReason(message: string): string {
  const first = message.split('\n')[0] ?? message;
  return first.replace(/ at line \d+, column \d+:?$/, '');
}

export interface FrontMatter {
  yaml: string;
  /** File line of the first YAML line. */
  yamlLine: number;
  body: string;
  /** File line of the first body line. */
  bodyLine: number;
}

/** Splits `---\nyaml\n---\nbody`. Returns null when the file does not start with front matter. */
export function splitFrontMatter(text: string): FrontMatter | null {
  const lines = text.replace(/^﻿/, '').replace(/\r\n?/g, '\n').split('\n');
  if (lines[0]?.trimEnd() !== '---') return null;
  const end = lines.findIndex((line, i) => i > 0 && /^(---|\.\.\.)\s*$/.test(line));
  if (end < 0) return null;
  return {
    yaml: lines.slice(1, end).join('\n'),
    yamlLine: 2,
    body: lines.slice(end + 1).join('\n'),
    bodyLine: end + 2,
  };
}
