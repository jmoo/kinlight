import { z } from 'zod';

export const SOURCE_FORMAT_VERSION = 2;
export const BUNDLE_FORMAT_VERSION = 3;

export const ID_MAX = 64;
/** Lowercase words joined by single hyphens, at most `ID_MAX` characters and never beginning with `OWN_KEY_PREFIX`: `ellen-marsh`, `port-ellis`, `ww2`. */
export const Id = z
  .string()
  .regex(/^(?!x-)[a-z0-9]+(-[a-z0-9]+)*$/, 'an id is lowercase letters and digits joined by single hyphens, and does not begin with `x-`')
  .max(ID_MAX, `an id is at most ${ID_MAX} characters`);

/** A key beginning with this is the family's own: allowed anywhere in a source file, ignored and never published. */
export const OWN_KEY_PREFIX = 'x-';

export const Sex = z.enum(['f', 'm', 'x']);
export type Sex = z.infer<typeof Sex>;

/**
 * How a claim is known, strongest first.
 * - `record`: an original record states it (register, census, manifest, stone).
 * - `published`: a published history or obituary states it.
 * - `inferred`: no record states it; it is reasoned from records that do not say it outright.
 * - `trees`: only compiled family trees state it.
 * - `family`: told in the family, with no document found.
 */
export const Evidence = z.enum(['record', 'published', 'inferred', 'trees', 'family']);
export type Evidence = z.infer<typeof Evidence>;

export const TieKind = z.enum(['married', 'engaged', 'partner']);
export type TieKind = z.infer<typeof TieKind>;

/** How a tie ended. `unknown`: it did, and how is not known. */
export const TieEnd = z.enum(['divorce', 'annulment', 'separation', 'death', 'unknown']);
export type TieEnd = z.infer<typeof TieEnd>;

/**
 * How someone other than a parent in the tree brought a person up.
 * - `guardian`: took charge of them, by court order or family arrangement.
 * - `adoptive`: adopted them.
 * - `foster`: fostered them.
 * - `step`: a parent's partner who raised them.
 */
export const CareKind = z.enum(['guardian', 'adoptive', 'foster', 'step']);
export type CareKind = z.infer<typeof CareKind>;

export const MediaKind = z.enum(['photo', 'document', 'grave', 'object', 'book', 'map', 'other']);
export type MediaKind = z.infer<typeof MediaKind>;

export const PlaceKind = z.enum(['town', 'city', 'farm', 'worship', 'church', 'cemetery', 'building', 'district', 'county', 'port', 'sea', 'other']);
export type PlaceKind = z.infer<typeof PlaceKind>;

/** How much of a person is published, least first; each level publishes all that the one before does. */
export const PUBLISH_LEVELS = ['name-only', 'tree', 'tagline', 'full'] as const;
export const PublishLevel = z.enum(PUBLISH_LEVELS);
export type PublishLevel = z.infer<typeof PublishLevel>;

/** How dates are written out: `11 October 1884`, `October 11, 1884` or, for `ap`, `Oct. 11, 1884`. */
export const DateStyle = z.enum(['day-month-year', 'month-day-year', 'ap']);
export type DateStyle = z.infer<typeof DateStyle>;

const UNOPENABLE =
  'no browser can open this address. Check the site\'s name, and the number after it if there is one, and write any `<`, `>` or `"` as `%3C`, `%3E` or `%22`';

/** An http(s) address with a host, as a browser opens it, or null when no browser can or it holds whitespace, `<`, `>` or `"`. */
export function safeHref(candidate: string): string | null {
  const upToHost = /^https?:[/\\]{2,}[^/\\?#]*/i.exec(candidate)?.[0];
  if (upToHost === undefined) return null;
  try {
    // Hazard: a paragraph can nest thousands of addresses that each run to its end. Their hosts do not
    // overlap, and a host decides whether an address can be read, so one that fails is refused on that alone.
    // `URL` drops control characters from the end of what it is given, so it would pass a host that ends in one.
    if (/[\0-\x20]/.test(upToHost)) return null;
    new URL(upToHost);
    if (!/^https?:\/\/[^\s<>"]+$/i.test(candidate)) return null;
    const url = new URL(candidate);
    if ((url.protocol !== 'http:' && url.protocol !== 'https:') || !url.hostname) return null;
    return url.href;
  } catch {
    return null;
  }
}

/** An address for a person to open: what `safeHref` reads. */
export const WebUrl = z
  .string()
  .regex(/^https?:\/\/\S+$/, { error: 'a link must be an http or https URL', abort: true })
  .refine((url) => safeHref(url) !== null, UNOPENABLE);

export const Clipping = z
  .object({
    source: z.string().min(1),
    date: z.string().optional(),
    page: z.string().optional(),
    quote: z.string().min(1),
    url: WebUrl.optional(),
  });
export type Clipping = z.infer<typeof Clipping>;

export const SourceRef = z
  .object({
    title: z.string().min(1),
    url: WebUrl.optional(),
    note: z.string().optional(),
  });
export type SourceRef = z.infer<typeof SourceRef>;

export const Wanted = z
  .object({
    title: z.string().min(1),
    note: z.string().optional(),
  });
export type Wanted = z.infer<typeof Wanted>;

export const FamilyLink = z.object({ label: z.string().min(1), url: WebUrl });
export type FamilyLink = z.infer<typeof FamilyLink>;
