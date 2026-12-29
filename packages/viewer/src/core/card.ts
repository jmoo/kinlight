import { CARD_MOST, readSiteAddress } from '@kinlight/schema';

/** A printed card of one constellation, laid out in inches from its top left corner. Type is in points. */
export interface CardLayout {
  width: number;
  height: number;
  sky: Rect;
  /** From the edge of the sky, or of a code's own frame, out to the center of the outer rule. */
  skyFrame: number;
  /** The title and subtitle, centered up and down within it. */
  words: Rect;
  /** The code with its quiet zone; its outer rule is `inset` inside this square. Null on a card without one. */
  code: { x: number; y: number; side: number; inset: number } | null;
  type: { title: number; subtitle: number; address: number };
  /** From the foot of the code's square down to the address. */
  addressGap: number;
}

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** What one card is asked to be. Lengths are in inches. */
export interface CardRequest {
  width: number;
  height: number;
  bleed: number;
  /** A constellation's id, or null for the first. */
  constellation: string | null;
  /** The site's address, or null for a card without a code. */
  url: string | null;
  /** In place of the family's own words when given. */
  title: string | null;
  subtitle: string | null;
}

/** A card that cannot be made as asked. The message is for the person making it. */
export class CardError extends Error {}

/** The two rules of a frame, in inches: the same at every size, because a scaled hairline would not print. */
export const RULES = { outer: 0.65 / 72, inner: 0.2 / 72, apart: 1.33 / 72 };

/** The narrowest a module of the code is printed, in inches. */
const MODULE = 0.9 / 49.4;
/** From the edge of the code's square to its outer rule, in modules. */
const CODE_INSET = 0.9;
/** The shortest sky worth printing, in inches. */
const LEAST_SKY = 1;
/** The widest a code may be, beside the sky. */
const MOST_CODE = 1 / 3;

export const TOO_LONG = 'The address is too long for a card this small. Use a larger size or a shorter address.';

interface Measures {
  width: number;
  height: number;
  margin: number;
  code: number;
  gap: number;
  foot: number;
  title: number;
  subtitle: number;
  address: number;
}

const SMALL: Measures = { width: 5.5, height: 4.25, margin: 0.3, code: 0.9, gap: 0.15, foot: 0.38, title: 15, subtitle: 8, address: 4.6 };
const LARGE: Measures = { width: 8.5, height: 5.5, margin: 0.45, code: 1, gap: 0.2, foot: 0.52, title: 23, subtitle: 11, address: 5 };

/** Between the two sizes above, every measure is between theirs; past the larger they grow with the card; below the smaller they stay. */
function measuresFor(width: number, height: number): Measures {
  const between = Math.min((width - SMALL.width) / (LARGE.width - SMALL.width), (height - SMALL.height) / (LARGE.height - SMALL.height));
  const t = Math.min(1, Math.max(0, between));
  const grow = Math.max(1, Math.min(width / LARGE.width, height / LARGE.height));
  const at = (key: keyof Measures) => (SMALL[key] + (LARGE[key] - SMALL[key]) * t) * grow;
  return {
    width,
    height,
    margin: at('margin'),
    code: at('code'),
    gap: at('gap'),
    foot: at('foot'),
    title: at('title'),
    subtitle: at('subtitle'),
    address: at('address'),
  };
}

/** Lays out a card. `modules` is the side of the code's square in modules, quiet zone included, or null for no code. */
export function layoutCard(width: number, height: number, modules: number | null): CardLayout {
  const z = measuresFor(width, height);
  const side = Math.max(z.code, (modules ?? 0) * MODULE);
  const inset = (CODE_INSET * side) / (modules ?? z.code / MODULE);
  const skyFrame = (0.075 * z.code) / 1.4;
  const band = side - 2 * inset;
  const top = height - z.foot - band;
  const sky = { x: z.margin, y: z.margin, width: width - 2 * z.margin, height: top - z.gap - skyFrame - z.margin };
  if (sky.height < LEAST_SKY || side > sky.width * MOST_CODE) {
    throw new CardError(
      modules !== null && side > z.code
        ? TOO_LONG
        : 'A card this small has no room for a sky.',
    );
  }
  const right = sky.x + sky.width + skyFrame;
  const code = modules === null ? null : { x: right + inset - side, y: top - inset, side, inset };
  return {
    width,
    height,
    sky,
    skyFrame,
    words: { x: sky.x, y: top, width: (code ? code.x - z.gap : sky.x + sky.width) - sky.x, height: band },
    code,
    type: { title: z.title, subtitle: z.subtitle, address: z.address },
    addressGap: 0.05 * z.code,
  };
}

/** A line of type as the browser measures it: how wide its text is, and the room it has, in pixels. */
export type Measured = Pick<HTMLElement, 'scrollWidth' | 'clientWidth'>;

/** Whether a card's title and subtitle, `height` pixels tall together, fit a space `room` pixels tall without running past its side. */
export function wordsFit(lines: readonly Measured[], height: number, room: number): boolean {
  return height <= room && lines.every((line) => line.scrollWidth <= line.clientWidth);
}

/** The element that holds a card's title and any subtitle, inside the space for them. */
export interface Words {
  offsetHeight: number;
  children: ArrayLike<Measured>;
  parentElement: { clientHeight: number } | null;
}

/** How small the title may be set, beside its usual size. */
const LEAST = 0.4;

/** Sets the words smaller, by `resize`, until every line of them fits. Throws `CardError` when they are still too long at the smallest. */
export async function fitWords(words: Words, resize: (size: number) => Promise<void>): Promise<void> {
  for (let size = 1; size >= LEAST; size -= 0.02) {
    await resize(size);
    if (wordsFit(Array.from(words.children), words.offsetHeight, words.parentElement!.clientHeight)) return;
  }
  throw new CardError('The title and subtitle are too long for this card. Give shorter ones with --title and --subtitle.');
}

/** What a card's code holds: the site's address, naming the constellation unless `id` is empty. */
export function cardAddress(site: string, id: string): string {
  return id ? `${site}?c=${encodeURIComponent(id)}` : site;
}

/** The site's address as printed for someone to type. Only the host may be set in capitals. */
export function typedAddress(site: string): { host: string; path: string } {
  const { host, pathname } = new URL(site);
  return { host, path: pathname.replace(/\/$/, '') };
}

function length(params: URLSearchParams, key: string, least: number, most: number): number {
  const value = Number(params.get(key) || NaN);
  if (!Number.isFinite(value) || value < least) throw new CardError(`This page's address needs \`${key}\`, a length in inches.`);
  if (value > most) throw new CardError(`\`${key}\` can be at most ${most} inches.`);
  return value;
}

/** Reads a card from the print page's address: `w`, `h`, `bleed`, `c`, `url`, `title` and `subtitle`. */
export function readCard(params: URLSearchParams): CardRequest {
  const url = params.get('url');
  const site = url === null ? null : readSiteAddress(url);
  if (site && !site.ok) throw new CardError('The address must be an http:// or https:// address without a name, a password, `?` or `#`.');
  return {
    width: length(params, 'w', 1, CARD_MOST.side),
    height: length(params, 'h', 1, CARD_MOST.side),
    bleed: params.has('bleed') ? length(params, 'bleed', 0, CARD_MOST.bleed) : 0,
    constellation: params.get('c'),
    url: site && site.address,
    title: params.get('title'),
    subtitle: params.get('subtitle'),
  };
}
