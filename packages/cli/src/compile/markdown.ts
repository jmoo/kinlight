import { Id, safeHref } from '@kinlight/schema';
import { fromMarkdown } from 'mdast-util-from-markdown';
import type { Nodes, Parent, PhrasingContent, RootContent, Definition } from 'mdast';
import { encodeHref, plainText, serializeInline, normalizeRuns, type Run } from './inline.js';

export interface StoryProblem {
  /** 1-based line within the Markdown text. */
  line: number | undefined;
  message: string;
}

/** A link written `[[id]]` or `[[id|shown text]]`. */
export interface StoryLink {
  id: string;
  /** 1-based line in the text it was read from. */
  line: number | undefined;
}

export interface StoryRun extends Run {
  /** The id an internal link names. `text` is the shown text, or empty to show the name. */
  ref?: string;
}

/** Markdown read but not yet published: internal links still name ids. */
export interface Story {
  paragraphs: StoryRun[][];
  /** Every internal link, in the order written. */
  links: StoryLink[];
}

export interface PublishedStory {
  /** Paragraphs of the bundle's inline grammar. */
  paragraphs: string[];
  words: number;
}

/** The bundle address and published name of a person or place. */
export type LinkTarget = (id: string) => { href: string; name: string };

/** How far a story's Markdown may nest. */
const MAX_DEPTH = 100;

const WEB = /^https?:\/\/\S+$/;

/**
 * Reduces Markdown to paragraphs of runs. Emphasis, strong, http(s) links and internal links
 * survive; every other construct becomes plain text in its own paragraph.
 */
export function compileMarkdown(markdown: string, problems: StoryProblem[]): Story {
  const { source, tokens } = protectLinks(markdown);
  const restore = (text: string) => text.replace(TOKEN, (_, n: string) => tokens[Number(n)]!.raw);
  const tree = fromMarkdown(source);
  const definitions = new Map<string, Definition>();
  const waiting: { node: Nodes; depth: number }[] = [{ node: tree, depth: 0 }];
  for (let next = waiting.pop(); next; next = waiting.pop()) {
    const { node, depth } = next;
    if (depth > MAX_DEPTH) {
      problems.push({ line: node.position?.start.line, message: `quotes, lists or emphasis are written inside one another more than ${MAX_DEPTH} deep in a story. Take some of them out.` });
      return { paragraphs: [], links: [] };
    }
    if (node.type === 'definition') definitions.set(node.identifier.toLowerCase(), node);
    if ('children' in node) for (const child of [...node.children].reverse()) waiting.push({ node: child, depth: depth + 1 });
  }

  const paragraphs: StoryRun[][] = [];
  const links: StoryLink[] = [];
  const style = { strong: false, em: false, href: undefined as string | undefined };

  const htmlLines = new Set<number | undefined>();
  const html = (line: number | undefined, value: string) => {
    if (htmlLines.has(line)) return;
    htmlLines.add(line);
    problems.push({ line, message: rawHtml(restore(value)) });
  };

  const linkTarget = (written: string, line: number | undefined): string | undefined => {
    const url = restore(written);
    const web = WEB.test(url);
    if (web && safeHref(encodeHref(url)) !== null) return url;
    problems.push({
      line,
      message: web
        ? `the address of the link to \`${url}\` cannot be opened. Check the site's name, and the number after it if there is one.`
        : `the link to \`${url}\` is not a web address. Links must start with http:// or https://.`,
    });
    return undefined;
  };

  const run = (text: string): Run => ({
    text,
    strong: style.strong,
    em: style.em,
    ...(style.href !== undefined ? { href: style.href } : {}),
  });

  const internal = (token: Token, line: number | undefined, into: StoryRun[]) => {
    const problem = token.problem ?? (token.link && style.href !== undefined ? insideLink(token.raw) : undefined);
    if (problem !== undefined) problems.push({ line, message: problem });
    if (!token.link || problem !== undefined) {
      into.push(run(token.raw));
      return;
    }
    links.push({ id: token.link.id, line });
    into.push({ ...run(token.link.shown), ref: token.link.id });
  };

  const text = (value: string, start: number | undefined, into: StoryRun[]) => {
    let line = start;
    value.split(TOKEN).forEach((part, i) => {
      const token = i % 2 === 1 ? tokens[Number(part)]! : undefined;
      if (token) internal(token, line, into);
      else into.push(run(part));
      if (line !== undefined) line += lineBreaks(token?.raw ?? part);
    });
  };

  const inline = (nodes: readonly PhrasingContent[], into: StoryRun[]) => {
    for (const node of nodes) {
      const line = node.position?.start.line;
      switch (node.type) {
        case 'text':
          text(node.value, line, into);
          break;
        case 'inlineCode':
          into.push(run(restore(node.value)));
          break;
        case 'break':
          into.push(run(' '));
          break;
        case 'emphasis':
        case 'strong': {
          const key = node.type === 'strong' ? 'strong' : 'em';
          const before = style[key];
          style[key] = true;
          inline(node.children, into);
          style[key] = before;
          break;
        }
        case 'link':
        case 'linkReference': {
          const url =
            node.type === 'link' ? node.url : definitions.get(node.identifier.toLowerCase())?.url;
          const href = url === undefined ? undefined : linkTarget(url, line);
          const before = style.href;
          if (href !== undefined && before === undefined) style.href = href;
          inline(node.children, into);
          style.href = before;
          break;
        }
        case 'image':
        case 'imageReference':
          if (node.alt) into.push(run(restore(node.alt)));
          break;
        case 'html':
          html(line, node.value);
          break;
        default:
          if ('children' in node) inline((node as Parent).children as PhrasingContent[], into);
          else if ('value' in node) into.push(run(restore(String(node.value))));
      }
    }
  };

  const block = (nodes: readonly RootContent[]) => {
    for (const node of nodes) {
      switch (node.type) {
        case 'paragraph':
        case 'heading': {
          const runs: StoryRun[] = [];
          inline(node.children, runs);
          paragraphs.push(runs);
          break;
        }
        case 'code':
          for (const part of restore(node.value).split(/\n\s*\n/)) paragraphs.push([{ text: part, strong: false, em: false }]);
          break;
        case 'html':
          html(node.position?.start.line, node.value);
          break;
        case 'definition':
        case 'thematicBreak':
          break;
        default:
          if ('children' in node) block((node as Parent).children as RootContent[]);
      }
    }
  };
  block(tree.children);
  return { paragraphs, links };
}

/** Writes a story in the bundle's inline grammar, each internal link pointing at its target. */
export function publishStory(story: Story, target: LinkTarget): PublishedStory {
  const resolve = ({ ref, ...run }: StoryRun): Run => {
    if (ref === undefined) return run;
    const { href, name } = target(ref);
    return { ...run, text: run.text || name, href };
  };
  const kept = story.paragraphs.map((runs) => normalizeRuns(runs.map(resolve))).filter((runs) => runs.length > 0);
  const words = kept.reduce((sum, runs) => sum + countWords(plainText(runs)), 0);
  return { paragraphs: kept.map(serializeInline), words };
}

interface Token {
  /** The text as written, restored wherever the token is not read as a link. */
  raw: string;
  link?: { id: string; shown: string };
  problem?: string;
}

// Internal links are cut out of the Markdown before it is parsed, so CommonMark never reads
// their brackets, and stand in it as U+FDD0, a number, U+FDD1. A U+FDD0 already in the text
// becomes a token of its own, so every one the parser sees is a stand-in.
const OPEN = '\uFDD0';
const CLOSE = '\uFDD1';
const TOKEN = /\uFDD0(\d+)\uFDD1/g;
const BLANK_LINE = /\n[ \t]*\n/g;

function protectLinks(markdown: string): { source: string; tokens: Token[] } {
  const tokens: Token[] = [];
  let source = '';
  const stand = (token: Token) => {
    source += `${OPEN}${tokens.length}${CLOSE}`;
    tokens.push(token);
  };
  let close = -1;
  let blank = -1;
  for (let i = 0; i < markdown.length; i++) {
    const c = markdown[i]!;
    if (c === '\\' && (markdown[i + 1] === '\\' || markdown[i + 1] === '[')) {
      source += markdown.slice(i, i + 2);
      i++;
      continue;
    }
    if (c === OPEN) {
      stand({ raw: c });
      continue;
    }
    if (c !== '[' || markdown[i + 1] !== '[') {
      source += c;
      continue;
    }
    if (close < i + 2) close = nextIndex(markdown.indexOf(']]', i + 2));
    if (blank < i) {
      BLANK_LINE.lastIndex = i;
      blank = nextIndex(BLANK_LINE.exec(markdown)?.index ?? -1);
    }
    if (close === Infinity || blank < close) {
      source += c;
      continue;
    }
    stand(readLink(markdown.slice(i + 2, close), markdown.slice(i, close + 2)));
    i = close + 1;
  }
  return { source, tokens };
}

const nextIndex = (index: number) => (index < 0 ? Infinity : index);

function readLink(inner: string, raw: string): Token {
  const bar = inner.indexOf('|');
  const id = bar < 0 ? inner : inner.slice(0, bar);
  const shown = bar < 0 ? '' : inner.slice(bar + 1).trim();
  const quoted = quote(raw);
  if (inner.includes('[[')) {
    return { raw, problem: `\`${quoted}\` opens a link inside a link. Close the first with \`]]\` before opening another, or write \`\\[\\[\` to show two brackets as text.` };
  }
  if (id === '') {
    return { raw, problem: `\`${quoted}\` names no one. Write the id of a person or place between the brackets, such as \`[[ellen-marsh]]\`, or write \`\\[\\[\` to show two brackets as text.` };
  }
  if (!Id.safeParse(id).success) {
    return {
      raw,
      problem: `\`${quoted}\`: \`${quote(id)}\` is not an id. A link names a person or place by its id, lowercase letters and digits joined by single hyphens and not beginning with \`x-\`, such as \`[[ellen-marsh]]\`; to show two brackets as text, write \`\\[\\[\`.`,
    };
  }
  if (bar >= 0 && shown === '') {
    return { raw, problem: `\`${quoted}\` has nothing after \`|\`. Write the text to show after it, or remove the \`|\` to show the name.` };
  }
  return { raw, link: { id, shown } };
}

function insideLink(raw: string): string {
  return `\`${quote(raw)}\` is inside the text of another link, and a link cannot hold a link. Move it out of the \`[…](…)\`.`;
}

function quote(text: string): string {
  const flat = text.replace(/\s+/g, ' ');
  return flat.length > 40 ? `${flat.slice(0, 40)}…` : flat;
}

function lineBreaks(text: string): number {
  return text.split('\n').length - 1;
}

function rawHtml(value: string): string {
  const snippet = value.trim().split('\n')[0]!.slice(0, 40);
  return `raw HTML (\`${snippet}\`) is not allowed in a story. Write plain text, *emphasis*, **strong** or [a link](https://…) instead.`;
}

export function countWords(text: string): number {
  const trimmed = text.trim();
  return trimmed ? trimmed.split(/\s+/).length : 0;
}
