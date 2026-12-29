import { type InternalLinkKind, readInternalLink, safeHref } from '@kinlight/schema';

/**
 * The inline grammar of stories and descriptions: `*emphasis*`, `**strong**`,
 * `[text](http(s) url)`, `[text](person:<id>)`, `[text](place:<id>)`, and backslash
 * escapes for `\ * [ ]`. Everything else is literal text, including anything that
 * looks like HTML. The result is a tree of plain strings for the view to emit as
 * elements; nothing here is ever HTML.
 */
export type Inline =
  | { type: 'text'; text: string }
  | { type: 'em'; children: Inline[] }
  | { type: 'strong'; children: Inline[] }
  | { type: 'link'; href: string; children: Inline[] }
  /** A link to a person or place in the bundle, which may not exist. */
  | { type: 'ref'; kind: InternalLinkKind; id: string; children: Inline[] };

type Star = '*' | '**';
/** A piece of the source. Whatever nothing pairs with is shown as its `text`. */
interface Token {
  text: string;
  star?: Star;
  /** This star turns its style on or off. */
  paired?: true;
  /** For the `[` of a link: the index of the token its `]` makes, and the node it builds. */
  link?: { end: number; make: (children: Inline[]) => Inline };
}

const ESCAPABLE = new Set(['\\', '*', '[', ']']);

/** For each `(`, the index of the `)` that balances it with nothing between that no address holds: where an address ends. */
function closingParens(source: string): Map<number, number> {
  const out = new Map<number, number>();
  const open: number[] = [];
  for (let j = 0; j < source.length; j++) {
    const c = source[j]!;
    if (c === '(') open.push(j);
    else if (c === ')') {
      const at = open.pop();
      if (at !== undefined) out.set(at, j);
    } else if (/[\s<>"]/.test(c)) open.length = 0;
  }
  return out;
}

/** The node a `[text](address)` makes, or null when the address is neither a safe URL nor an internal link. */
function linkTo(address: string): ((children: Inline[]) => Inline) | null {
  const href = safeHref(address);
  if (href) return (children) => ({ type: 'link', href, children });
  const ref = readInternalLink(address);
  if (ref) return (children) => ({ type: 'ref', ...ref, children });
  return null;
}

/**
 * The source cut into tokens, with stars paired and links found. `*` and `**` are paired apart from
 * each other, so their stretches may overlap. Nothing pairs across the edge of a link.
 */
function read(source: string): Token[] {
  const tokens: Token[] = [];
  const parens = closingParens(source);
  /** The star of each kind that nothing has closed yet, and every `[` that may still open a link, by index. */
  const stars: Partial<Record<Star, number>> = {};
  let brackets: number[] = [];
  /** The last token that is not a star: two stars with nothing between them do not pair. */
  let content = -1;
  const text = (t: string) => (content = tokens.push({ text: t }) - 1);

  let i = 0;
  while (i < source.length) {
    const c = source[i]!;
    if (c === '\\' && i + 1 < source.length && ESCAPABLE.has(source[i + 1]!)) {
      text(source[i + 1]!);
      i += 2;
    } else if (c === '*') {
      const star: Star = source[i + 1] === '*' ? '**' : '*';
      const opener = stars[star];
      const at = tokens.push({ text: star, star }) - 1;
      if (opener !== undefined && content > opener) {
        tokens[opener]!.paired = tokens[at]!.paired = true;
        delete stars[star];
        while (brackets.length && brackets[brackets.length - 1]! > opener) brackets.pop();
      } else stars[star] = at;
      i += star.length;
    } else if (c === '[') {
      brackets.push(text(c));
      i++;
    } else if (c === ']' && source[i + 1] === '(') {
      const open = brackets[brackets.length - 1];
      const end = parens.get(i + 1);
      const make = open !== undefined && open < tokens.length - 1 && end !== undefined ? linkTo(source.slice(i + 2, end)) : null;
      const at = text(c);
      i++;
      if (!make) continue;
      tokens[open!]!.link = { end: at, make };
      brackets = [];
      for (const star of ['*', '**'] as const) if (stars[star]! > open!) delete stars[star];
      i = end! + 1;
    } else {
      let j = i + 1;
      while (j < source.length && !'\\*[]'.includes(source[j]!)) j++;
      text(source.slice(i, j));
      i = j;
    }
  }
  return tokens;
}

interface Styled {
  node: Inline;
  em: boolean;
  strong: boolean;
}

/** The nodes of a stretch of tokens, a link's own nodes inside it. */
function nodesOf(tokens: readonly Token[], from: number, to: number): Inline[] {
  const runs: Styled[] = [];
  let em = false;
  let strong = false;
  for (let i = from; i < to; i++) {
    const { text, star, paired, link } = tokens[i]!;
    if (paired) {
      if (star === '*') em = !em;
      else strong = !strong;
    } else if (link) {
      runs.push({ node: link.make(nodesOf(tokens, i + 1, link.end)), em, strong });
      i = link.end;
    } else runs.push({ node: { type: 'text', text }, em, strong });
  }
  return nest(runs);
}

/** Styled runs as a tree. Where both styles start, the one that goes on longer holds the other. */
function nest(runs: readonly Styled[]): Inline[] {
  const out: Inline[] = [];
  let i = 0;
  const reach = (style: 'em' | 'strong') => {
    let j = i;
    while (j < runs.length && runs[j]![style]) j++;
    return j;
  };
  while (i < runs.length) {
    const em = reach('em');
    const strong = reach('strong');
    const end = Math.max(em, strong);
    if (end > i) {
      const type = strong === end ? 'strong' : 'em';
      out.push({ type, children: nest(runs.slice(i, end).map((run) => ({ ...run, [type]: false }))) });
      i = end;
      continue;
    }
    const { node } = runs[i++]!;
    const last = out[out.length - 1];
    if (node.type === 'text' && last?.type === 'text') last.text += node.text;
    else out.push(node);
  }
  return out;
}

export function parseInline(source: string): Inline[] {
  const tokens = read(source);
  return nodesOf(tokens, 0, tokens.length);
}

/** The text of a parsed paragraph with the markup taken out. */
export function plainText(nodes: Inline[]): string {
  return nodes.map((n) => (n.type === 'text' ? n.text : plainText(n.children))).join('');
}
