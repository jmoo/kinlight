import { z } from 'zod';
import { BundleAreaPiece, Lat, Lon } from './area.js';
import {
  BUNDLE_FORMAT_VERSION,
  CareKind,
  Clipping,
  DateStyle,
  Evidence,
  FamilyLink,
  Id,
  ID_MAX,
  MediaKind,
  PlaceKind,
  Sex,
  SourceRef,
  TieEnd,
  TieKind,
  Wanted,
  WebUrl,
} from './common.js';
import { isFuzzyDate, LAST_YEAR } from './dates.js';

/** A year, a year and month, or a full day. */
export const BundleCalendarDate = z.object({
  year: z.number().int().min(1).max(LAST_YEAR),
  month: z.number().int().min(1).max(12).optional(),
  day: z.number().int().min(1).max(31).optional(),
});

export const BundleDateQualifier = z.enum(['about', 'before', 'after']);

/** A date, or with `to` a range that starts on it. */
export const BundleDate = z
  .object({
    ...BundleCalendarDate.shape,
    qualifier: BundleDateQualifier.optional(),
    to: BundleCalendarDate.optional(),
  })
  .refine(isFuzzyDate, 'a date is a real day, month or year; a range has no qualifier and does not end before it starts');
export type BundleDate = z.infer<typeof BundleDate>;

/** A path inside the bundle, relative to the manifest: `media/3fa9c1d2e4b7.webp`. */
const SEGMENT = '[A-Za-z0-9_-][A-Za-z0-9._-]*';

export const BundlePath = z
  .string()
  .regex(
    new RegExp(`^${SEGMENT}(?:/${SEGMENT})*$`),
    'a bundle path is relative, and no segment begins with a dot',
  );

/** The bundle path of a picture. The name's ending is what a web server tells a browser the file is, so no other kind of file can be opened as one. */
export const BundlePicturePath = z
  .string()
  .regex(
    new RegExp(`^${SEGMENT}(?:/${SEGMENT})*\\.(?:webp|jpe?g|png)$`),
    'a picture is a bundle path that ends in .webp, .jpg, .jpeg or .png',
  );

/** What an internal link in story text names. */
export const InternalLinkKind = z.enum(['person', 'place']);
export type InternalLinkKind = z.infer<typeof InternalLinkKind>;

/** The address of an internal link in the inline grammar: `person:<id>` or `place:<id>`. */
export function internalLink(kind: InternalLinkKind, id: string): string {
  return `${kind}:${id}`;
}

const INTERNAL_LINK = new RegExp(`^(person|place):(.{1,${ID_MAX}})$`);

/** The person or place an inline link address names, or null when it is not an internal link. */
export function readInternalLink(href: string): { kind: InternalLinkKind; id: string } | null {
  const match = INTERNAL_LINK.exec(href);
  if (!match || !Id.safeParse(match[2]).success) return null;
  return { kind: match[1] as InternalLinkKind, id: match[2]! };
}

export const ParentSlot = z.enum(['father', 'mother']);
export type ParentSlot = z.infer<typeof ParentSlot>;

/** A parent. `slot` is the key the source names them under, which says nothing of their sex. */
export const BundleParent = z.object({
  id: Id,
  slot: ParentSlot.optional(),
  evidence: Evidence.optional(),
  note: z.string().optional(),
});
export type BundleParent = z.infer<typeof BundleParent>;

export const BundleCarer = z.object({
  id: Id,
  /** Absent when the source does not say, or withholds it. */
  kind: CareKind.optional(),
  from: BundleDate.optional(),
  to: BundleDate.optional(),
  note: z.string().optional(),
});
export type BundleCarer = z.infer<typeof BundleCarer>;

const PixelSize = z.number().int().positive();

export const BundleMedia = z
  .object({
    kind: MediaKind.optional(),
    title: z.string(),
    caption: z.string().optional(),
    date: z.string().optional(),
    credit: z.string().optional(),
    /** Where the original can be seen, for a person to open. */
    url: WebUrl.optional(),
    /** The picture itself. Absent for a card that only links out. */
    src: BundlePicturePath.optional(),
    thumb: BundlePicturePath.optional(),
    /** Pixel size of `src`, so the viewer can reserve space before it loads. */
    w: PixelSize.optional(),
    h: PixelSize.optional(),
  });
export type BundleMedia = z.infer<typeof BundleMedia>;

/** How much of a life has come down: 0 a name, 4 a whole life. */
export const Light = z.number().int().min(0).max(4);

export const BundlePerson = z
  .object({
    id: Id,
    name: z.string(),
    /** The name beside the star and in search results. Absent means `name`. */
    short: z.string().optional(),
    /** The briefest form of the name, for crowded lists and a sky with every star labeled. Absent means `short`, then `name`. */
    brief: z.string().optional(),
    /** Other names to find the person by. */
    aka: z.array(z.object({ name: z.string() })).optional(),
    sex: Sex.optional(),
    born: BundleDate.optional(),
    died: BundleDate.optional(),
    living: z.literal(true).optional(),
    placeholder: z.literal(true).optional(),
    /** Not offered in the list of people a reader can view the sky as. Absent when offered. */
    viewAs: z.literal(false).optional(),
    /** The people this person descends from in the tree, father's slot first. */
    parents: z.array(BundleParent).optional(),
    /** People who brought this person up and are not among `parents`. */
    raisedBy: z.array(BundleCarer).optional(),
    /** Present on everyone when the sky has constellations, and on no one when it has none. */
    constellation: Id.optional(),
    place: Id.optional(),
    /**
     * The places the story links to, in order of first mention, then the places listed for the
     * person that the story does not link, in list order; without repeats. May include `place`.
     * A note is plain text, never Markdown.
     */
    places: z.array(z.object({ id: Id, note: z.string().optional() })).optional(),
    line: z.string().optional(),
    tagline: z.string().optional(),
    tags: z.array(Id).optional(),
    order: z.number().optional(),
    light: Light,
    /**
     * Paragraphs of inline Markdown: emphasis, strong, and links to http(s) addresses or to
     * `person:<id>` and `place:<id>` in this bundle. Never HTML.
     */
    story: z.array(z.string()).optional(),
    /** In plain words, which parts of the story are on record and which are told. */
    evidenceNote: z.string().optional(),
    clippings: z.array(Clipping).optional(),
    media: z.array(BundleMedia).optional(),
    wanted: z.array(Wanted).optional(),
    sources: z.array(SourceRef).optional(),
  });
export type BundlePerson = z.infer<typeof BundlePerson>;

/** One tie between two people, `a` sorting before `b`. A couple may have several, each a spell of its own. */
export const BundleTie = z
  .object({
    a: Id,
    b: Id,
    /** Absent when the source does not say what the tie was. */
    kind: TieKind.optional(),
    /** Absent for a tie not said to have ended. */
    ended: TieEnd.optional(),
    from: BundleDate.optional(),
    to: BundleDate.optional(),
    note: z.string().optional(),
  });
export type BundleTie = z.infer<typeof BundleTie>;

/** The most pixels an old map's image has across or down in a bundle. */
export const OLD_MAP_MAX_SIDE = 8192;

const Side = z.number().int().positive().max(OLD_MAP_MAX_SIDE);

/** An old map of a place: a picture in the bundle and where it lies on the ground. */
export const BundleOldMap = z.object({
  /** The map's picture. */
  src: BundlePicturePath,
  /** Pixel size of `src`. */
  w: Side,
  h: Side,
  title: z.string(),
  year: z.number().int().optional(),
  /** Who made the map and where the scan is from. A reader shows it whenever it draws the map. */
  credit: z.string(),
  /**
   * Where each pixel of `src` lies, as `[a, b, c, d, e, f]`: the point `px` pixels from the
   * picture's left edge and `py` down from its top lies at world `x = a·px + c·py + e`,
   * `y = b·px + d·py + f`, in Web Mercator meters with y negated so that north is up.
   */
  fit: z.tuple([z.number(), z.number(), z.number(), z.number(), z.number(), z.number()]),
});
export type BundleOldMap = z.infer<typeof BundleOldMap>;

const PLACE_WORDS = {
  tagline: z.string().optional(),
  /**
   * The place's story: paragraphs of inline Markdown under the same rule as a person's. Its
   * links name people and places but put the place on no one's path.
   */
  story: z.array(z.string()).optional(),
  media: z.array(BundleMedia).optional(),
  sources: z.array(SourceRef).optional(),
};

/** What only one constellation's land shows of a place. */
export const BundlePlaceWords = z.object(PLACE_WORDS);
export type BundlePlaceWords = z.infer<typeof BundlePlaceWords>;

export const BundlePlace = z
  .object({
    name: z.string(),
    /** The place's label on the map. Absent means `name`. */
    short: z.string().optional(),
    region: z.string().optional(),
    /** Absent when the source does not say. */
    kind: PlaceKind.optional(),
    lat: Lat.optional(),
    lon: Lon.optional(),
    /** A historic picture of the place, with the pixel size of `src`. */
    backdrop: z.object({ src: BundlePicturePath, w: PixelSize, h: PixelSize, credit: z.string().optional() }).optional(),
    /** The place this one sits inside. */
    within: Id.optional(),
    /** The place's land, one piece per polygon. */
    area: z.array(BundleAreaPiece).optional(),
    /** A streets file in the bundle: the modern streets and water around the place. */
    streets: BundlePath.optional(),
    /** Old maps of the place, in the order the source lists them. */
    maps: z.array(BundleOldMap).optional(),
    ...PLACE_WORDS,
    /** Constellation id to what only its land shows, after what the place shows everywhere. */
    constellations: z.record(Id, BundlePlaceWords).optional(),
  });
export type BundlePlace = z.infer<typeof BundlePlace>;

export const BundleTag = z
  .object({
    label: z.string(),
    group: z.string().optional(),
    order: z.number().optional(),
  });
export type BundleTag = z.infer<typeof BundleTag>;

export const BundleConstellation = z.object({
  id: Id,
  title: z.string(),
  subtitle: z.string().optional(),
  description: z.array(z.string()).optional(),
  anchor: Id,
  home: Id.optional(),
  start: z.array(Id).optional(),
});
export type BundleConstellation = z.infer<typeof BundleConstellation>;

export const BundleFamily = z
  .object({
    title: z.string(),
    subtitle: z.string().optional(),
    /** Paragraphs of inline Markdown, under the same rule as a story. */
    description: z.array(z.string()).optional(),
    anchor: Id.optional(),
    home: Id.optional(),
    start: z.array(Id).optional(),
    regions: z.array(z.string()).optional(),
    links: z.array(FamilyLink).optional(),
    /** How a reader writes dates out. Absent means `day-month-year`. */
    dateStyle: DateStyle.optional(),
    /** Two or more trees in one sky, in the order they are offered. Absent for a single tree. */
    constellations: z.array(BundleConstellation).optional(),
  });
export type BundleFamily = z.infer<typeof BundleFamily>;

/** `data.<hash>.json`: everyone, in one file. */
export const BundleData = z
  .object({
    people: z.array(BundlePerson),
    ties: z.array(BundleTie),
    places: z.record(Id, BundlePlace),
    tags: z.record(Id, BundleTag),
  });
export type BundleData = z.infer<typeof BundleData>;

/**
 * What a compiler writes. To read a bundle, use the readers in `tolerant.ts`.
 *
 * `manifest.json`, the one file with a fixed name. A viewer fetches it first, checks
 * `version`, then fetches `data`. Every other file name carries a hash of its contents.
 */
export const BundleManifest = z
  .object({
    kinlight: z.literal('bundle'),
    version: z.literal(BUNDLE_FORMAT_VERSION),
    /** RFC 3339 time the bundle was compiled. */
    generated: z.string(),
    /** The program that wrote the bundle, for bug reports: `kinlight 0.1.0`. */
    generator: z.string().optional(),
    family: BundleFamily,
    data: BundlePath,
    counts: z.object({ people: z.number().int(), media: z.number().int() }),
  });
export type BundleManifest = z.infer<typeof BundleManifest>;

const AnyBundleManifest = z.object({ kinlight: z.literal('bundle'), version: z.number() });

/** Whether parsed JSON is a bundle's manifest, of this version or any other. */
export const isBundleManifest = (json: unknown): json is z.infer<typeof AnyBundleManifest> => AnyBundleManifest.safeParse(json).success;
