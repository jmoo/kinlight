export interface Run {
  text: string;
  strong: boolean;
  em: boolean;
  /** An http(s) URL, or an internal link: `person:<id>` or `place:<id>`. */
  href?: string;
}

const ESCAPE = /[\\*[\]]/g;

export function escapeText(text: string): string {
  return text.replace(ESCAPE, (c) => `\\${c}`);
}

/** An address with every character percent-encoded that the inline grammar does not allow in one. */
export function encodeHref(href: string): string {
  return href.replace(/[\0-\x1f\s()<>"\\]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase().padStart(2, '0')}`);
}

function sameStyle(a: Run, b: Run): boolean {
  return a.strong === b.strong && a.em === b.em && a.href === b.href;
}

/**
 * The canonical form of a paragraph: whitespace collapsed and trimmed, and each stretch of
 * whitespace styled only as far as the text on both sides of it, so delimiters hug words.
 */
export function normalizeRuns(input: readonly Run[]): Run[] {
  const pieces: (Run & { space: boolean })[] = [];
  for (const raw of input) {
    const text = raw.text.replace(/\s+/g, ' ');
    for (const part of text.split(/( )/)) {
      if (part === '') continue;
      const previous = pieces[pieces.length - 1];
      if (part === ' ' && previous?.space) continue;
      pieces.push({ ...raw, text: part, space: part === ' ' });
    }
  }
  while (pieces[0]?.space) pieces.shift();
  while (pieces[pieces.length - 1]?.space) pieces.pop();

  const runs: Run[] = [];
  pieces.forEach((piece, i) => {
    let run: Run = { text: piece.text, strong: piece.strong, em: piece.em };
    if (piece.href !== undefined) run.href = piece.href;
    if (piece.space) {
      const before = pieces[i - 1]!;
      const after = pieces[i + 1]!;
      const linked = before.href === after.href;
      run = { text: ' ', strong: linked && before.strong && after.strong, em: linked && before.em && after.em };
      if (linked && before.href !== undefined) run.href = before.href;
    }
    const last = runs[runs.length - 1];
    if (last && sameStyle(last, run)) last.text += run.text;
    else runs.push(run);
  });
  return runs;
}

/** Serialises runs to the bundle's inline grammar. See `parseInline` for the grammar itself. */
export function serializeInline(input: readonly Run[]): string {
  const runs = normalizeRuns(input);
  let out = '';
  let strong = false;
  let em = false;
  let href: string | undefined;
  const toggle = (wantStrong: boolean, wantEm: boolean) => {
    if (strong !== wantStrong) out += '**';
    if (em !== wantEm) out += '*';
    strong = wantStrong;
    em = wantEm;
  };
  for (const run of runs) {
    if (run.href !== href) {
      toggle(false, false);
      if (href !== undefined) out += `](${encodeHref(href)})`;
      href = run.href;
      if (href !== undefined) out += '[';
    }
    toggle(run.strong, run.em);
    out += escapeText(run.text);
  }
  toggle(false, false);
  if (href !== undefined) out += `](${encodeHref(href)})`;
  return out;
}

/**
 * The reference reader for the inline grammar, used to prove the writer round-trips.
 *
 * Grammar, read left to right:
 * - `\` followed by one of `\ * [ ]` is that character, literally.
 * - `**` toggles strong; otherwise a single `*` toggles emphasis. A run of three is `**` then `*`.
 * - `[` starts link text, which ends at the next unescaped `]` immediately followed by `(`;
 *   the address runs to the next `)` and is an http(s) URL as `encodeHref` leaves it, or
 *   `person:<id>` or `place:<id>`.
 * - Everything else is literal text. There is no HTML.
 *
 * Writers keep both toggles off at each `[`, at each `]`, and at the end of the paragraph.
 */
export function parseInline(source: string): Run[] {
  const runs: Run[] = [];
  let strong = false;
  let em = false;
  let href: string | undefined;
  let text = '';
  const flush = () => {
    if (text) runs.push(href === undefined ? { text, strong, em } : { text, strong, em, href });
    text = '';
  };
  for (let i = 0; i < source.length; i++) {
    const c = source[i]!;
    if (c === '\\' && i + 1 < source.length && '\\*[]'.includes(source[i + 1]!)) {
      text += source[++i];
    } else if (c === '*') {
      flush();
      if (source[i + 1] === '*') {
        strong = !strong;
        i++;
      } else {
        em = !em;
      }
    } else if (c === '[' && href === undefined) {
      const close = findClose(source, i + 1);
      const end = close >= 0 && source[close + 1] === '(' ? source.indexOf(')', close + 2) : -1;
      if (end < 0) {
        text += c;
        continue;
      }
      flush();
      href = source.slice(close + 2, end);
      const inner = parseInline(source.slice(i + 1, close));
      for (const run of inner) {
        runs.push({ text: run.text, strong: strong !== run.strong, em: em !== run.em, href });
      }
      href = undefined;
      i = end;
    } else {
      text += c;
    }
  }
  flush();
  return runs;
}

function findClose(source: string, from: number): number {
  for (let i = from; i < source.length; i++) {
    if (source[i] === '\\') i++;
    else if (source[i] === ']') return i;
  }
  return -1;
}

export function plainText(runs: readonly Run[]): string {
  return runs.map((run) => run.text).join('');
}
