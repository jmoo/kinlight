import { z } from 'zod';
import {
  CareKind,
  Clipping,
  DateStyle,
  Evidence,
  FamilyLink,
  Id,
  MediaKind,
  PlaceKind,
  PublishLevel,
  SOURCE_FORMAT_VERSION,
  Sex,
  SourceRef,
  TieEnd,
  TieKind,
  Wanted,
  WebUrl,
} from './common.js';
import { Lat, Lon } from './area.js';
import { FIRST_YEAR_AS_NUMBER, parseDate } from './dates.js';

export const DateString = z.string();
/** A year that YAML read as a number. Which numbers are years is `parseDate`'s to say, and its range is written into the JSON Schema. */
export const DateYear = z.number().int();

/** A date as written in a source file. YAML reads a bare year as an integer. */
export const DateText = z
  .union([DateYear, DateString])
  .superRefine((value, ctx) => {
    if (parseDate(value) !== null) return;
    const early = typeof value === 'number' && value > 0 && value < FIRST_YEAR_AS_NUMBER;
    ctx.addIssue({
      code: 'custom',
      message: early
        ? `a year before 1000 is written with four digits and in quotes, such as "${String(value).padStart(4, '0')}", because without them it is read as the number ${value}`
        : 'a date is a real day, month or year written YYYY-MM-DD, YYYY-MM or YYYY, with four digits for the year, alone or after `about`, `before` or `after` and one space, or a range such as 1865..1870',
    });
  });

/** A parent, by id alone or with how the link is known. */
export const ParentLink = z.object({ id: Id, evidence: Evidence.optional(), note: z.string().optional() }).strict();
export const ParentRef = z.union([Id, ParentLink]);
export type ParentRef = z.infer<typeof ParentRef>;

/** A partner, by id alone or with what is known of the tie. A couple may have several. */
export const PartnerLink = z
  .object({
    id: Id,
    kind: TieKind.optional(),
    ended: TieEnd.optional(),
    from: DateText.optional(),
    to: DateText.optional(),
    note: z.string().optional(),
  })
  .strict();
export const PartnerRef = z.union([Id, PartnerLink]);
export type PartnerRef = z.infer<typeof PartnerRef>;

/** Someone who raised a person, by id alone or with the kind of care and its years. */
export const CarerLink = z
  .object({
    id: Id,
    kind: CareKind.optional(),
    from: DateText.optional(),
    to: DateText.optional(),
    note: z.string().optional(),
  })
  .strict();
export const CarerRef = z.union([Id, CarerLink]);
export type CarerRef = z.infer<typeof CarerRef>;

/** The most characters a place note holds, once trimmed. */
export const PLACE_NOTE_MAX = 200;
/** The shape of a place note in text, for tools that validate with the generated JSON Schema: 1 to `PLACE_NOTE_MAX` characters on one line, any space around them aside. */
export const PLACE_NOTE_PATTERN = `^\\s*\\S(?:[^\\r\\n]{0,${PLACE_NOTE_MAX - 2}}\\S)?\\s*$`;

/** Why a place belongs to a person's life: plain text on one line, trimmed, 1 to `PLACE_NOTE_MAX` characters. Never Markdown. */
export const PlaceNote = z
  .string()
  .trim()
  .superRefine((note, ctx) => {
    const length = [...note].length;
    if (length === 0) ctx.addIssue({ code: 'custom', message: 'the note is empty. Write one, or remove `note`' });
    else if (/[\r\n]/.test(note)) ctx.addIssue({ code: 'custom', message: 'a note is one line. Join its lines, and tell anything longer in the story' });
    else if (length > PLACE_NOTE_MAX) {
      ctx.addIssue({ code: 'custom', message: `a note is at most ${PLACE_NOTE_MAX} characters, and this one has ${length}. Shorten it, and tell the rest in the story` });
    }
  });

/** A place in a person's life, by id alone or with a note on why. */
export const PlaceLink = z.object({ id: Id, note: PlaceNote.optional() }).strict();
export const PlaceRef = z.union([Id, PlaceLink], {
  error: 'each entry is a place id, or `id:` with a place id and an optional `note:`',
});
export type PlaceRef = z.infer<typeof PlaceRef>;

export const SourceMedia = z
  .object({
    /** Path to a file, relative to the family folder. Omit for a card that only links out. */
    file: z.string().min(1).optional(),
    kind: MediaKind.optional(),
    title: z.string().min(1),
    caption: z.string().optional(),
    date: z.string().optional(),
    credit: z.string().optional(),
    /** Where the original can be seen. */
    url: WebUrl.optional(),
  })
  .strict();
export type SourceMedia = z.infer<typeof SourceMedia>;

/** The YAML front matter of `people/<id>.md`. The Markdown body below it is the story. */
export const SourcePerson = z
  .object({
    name: z.string().min(1),
    /** A shorter name for the sky label and search results. */
    short: z.string().min(1).optional(),
    /** The briefest form of the name, for crowded lists and a sky with every star labeled. Falls back to `short`, then `name`. */
    brief: z.string().min(1).optional(),
    /** Other names to find this person by: maiden names, nicknames, spellings. */
    aka: z.array(z.string().min(1)).optional(),
    sex: Sex.optional(),
    born: DateText.optional(),
    died: DateText.optional(),
    living: z.boolean().optional(),
    /** How much of this person is published, whatever the family's `living` settings say. */
    publish: PublishLevel.optional(),
    /** Someone known to have existed whose name is not yet known. */
    placeholder: z.boolean().optional(),
    /** `false` leaves this person out of the list of people a reader can view the sky as. */
    view_as: z.boolean().optional(),
    father: ParentRef.optional(),
    mother: ParentRef.optional(),
    partners: z.array(PartnerRef).optional(),
    /** People who brought this person up and are not their father or mother in the tree. */
    raised_by: z.array(CarerRef).optional(),
    /** The constellation this person is shown in, when the nearest anchor would choose wrongly. */
    constellation: Id.optional(),
    /** The place this person is most associated with; an id from `places.yaml`. */
    place: Id.optional(),
    /** Places in this person's life, each an id from `places.yaml`, with or without a note. They join the path after the places the story links. */
    places: z.array(PlaceRef).optional(),
    /** The family line this person is shown under, such as a surname. */
    line: z.string().min(1).optional(),
    tagline: z.string().min(1).optional(),
    tags: z.array(Id).optional(),
    /** Position among siblings when birth dates cannot order them. */
    order: z.number().optional(),
    /** Overrides the computed light, 0 (a name) to 4 (a whole life). */
    light: z.number().int().min(0).max(4).optional(),
    /** In plain words, which parts of the story are on record and which are told. */
    evidence_note: z.string().min(1).optional(),
    clippings: z.array(Clipping.strict()).optional(),
    media: z.array(SourceMedia).optional(),
    wanted: z.array(Wanted.strict()).optional(),
    sources: z.array(SourceRef.strict()).optional(),
  })
  .strict();
export type SourcePerson = z.infer<typeof SourcePerson>;

const OLD_MAP_POINTS = 'an old map needs at least three `points`, each a spot on the image (`x`, `y`) and where it lies on the ground (`lat`, `lon`)';

/** A spot on an old map that can still be found today, and where it lies on the ground. */
export const SourceMapPoint = z
  .object({
    /** Pixels from the image's left edge, as an image editor shows the picture upright. */
    x: z.number(),
    /** Pixels down from the image's top edge. */
    y: z.number(),
    lat: Lat,
    lon: Lon,
  })
  .strict();
export type SourceMapPoint = z.infer<typeof SourceMapPoint>;

/** A scanned old map of a place, fitted to the ground by points found both on it and on a modern map. */
export const SourceOldMap = z
  .object({
    /** The scan, relative to the family folder. */
    file: z.string().min(1),
    /** Plain text, such as "Plat of the Village of Hyde Park". */
    title: z.string().regex(/\S/, 'an old map needs a `title`, such as the name printed on it'),
    /** The year the map was made or surveyed. */
    year: z.number().int().optional(),
    /** Who made the map and where the scan is from. Shown whenever the map is drawn. */
    credit: z.string().regex(/\S/, 'an old map needs a `credit` saying who made it and where the scan is from'),
    /** Three or more; three fix the fit exactly, and more are fitted as closely as they allow. */
    points: z.array(SourceMapPoint).min(3, OLD_MAP_POINTS),
  })
  .strict();
export type SourceOldMap = z.infer<typeof SourceOldMap>;

/** A historic picture of a place, with who made it. */
export const BackdropPicture = z.object({ file: z.string().min(1), credit: z.string().optional() }).strict();
/** A place's backdrop, by path alone or with a credit. */
export const Backdrop = z.union([z.string().min(1), BackdropPicture]);
export type Backdrop = z.infer<typeof Backdrop>;

const PLACE_WORDS = {
  /** One sentence shown under the place's name. */
  tagline: z.string().min(1).optional(),
  /** A Markdown file telling the place's story, relative to the family folder. */
  story: z.string().min(1).optional(),
  /** Pictures and documents of the place, as a person's are written. */
  media: z.array(SourceMedia).optional(),
  sources: z.array(SourceRef.strict()).optional(),
};

/** What one constellation alone is shown of a place, beside what the place shows everywhere. */
export const SourcePlaceWords = z.object(PLACE_WORDS).strict();
export type SourcePlaceWords = z.infer<typeof SourcePlaceWords>;

export const SourcePlace = z
  .object({
    name: z.string().min(1),
    /** A shorter name for the place's label on the map, where its surroundings already say where it is. Falls back to `name`. */
    short: z.string().min(1).optional(),
    /** Places sharing a region are offered together as one filter. */
    region: z.string().min(1).optional(),
    kind: PlaceKind.optional(),
    /** With `lon`, or neither. */
    lat: Lat.optional(),
    lon: Lon.optional(),
    backdrop: Backdrop.optional(),
    /** The place this one sits inside, such as the town a house stands in; an id from `places.yaml`. */
    within: Id.optional(),
    /** A GeoJSON file holding the place's land, relative to the family folder. */
    area: z.string().min(1).optional(),
    /** A GeoJSON file holding the modern streets around the place, relative to the family folder. */
    streets: z.string().min(1).optional(),
    /** Scanned old maps of the place, each fitted to the ground. */
    maps: z.array(SourceOldMap).optional(),
    ...PLACE_WORDS,
    /** Constellation id to what only that constellation's land shows of the place. */
    constellations: z.record(Id, SourcePlaceWords).optional(),
  })
  .strict();
export type SourcePlace = z.infer<typeof SourcePlace>;

/** `places.yaml`: place id to place. */
export const SourcePlaces = z.record(Id, SourcePlace);
export type SourcePlaces = z.infer<typeof SourcePlaces>;

export const SourceTag = z
  .object({
    label: z.string().min(1),
    /** The heading the tag is offered under, such as "Wars". */
    group: z.string().min(1).optional(),
    order: z.number().optional(),
  })
  .strict();
export type SourceTag = z.infer<typeof SourceTag>;

/** `tags.yaml`: tag id to tag. */
export const SourceTags = z.record(Id, SourceTag);
export type SourceTags = z.infer<typeof SourceTags>;

/** One tree among several in a sky: its own name, introduction and anchor. */
export const SourceConstellation = z
  .object({
    id: Id,
    title: z.string().min(1),
    subtitle: z.string().optional(),
    description: z.string().optional(),
    /** Required: membership is reckoned from it. */
    anchor: Id,
    home: Id.optional(),
    start: z.array(Id).optional(),
  })
  .strict();
export type SourceConstellation = z.infer<typeof SourceConstellation>;

/** Who counts as living, and how much of them is published. */
export const SourceLiving = z
  .object({
    /** How much of someone living is published. */
    show: PublishLevel.default('name-only'),
    /** How to treat someone whose file does not settle whether they are living. */
    unmarked: z.enum(['living', 'not-living']).default('living'),
    /** Years after which someone born is taken to have died, or `never` to take nothing from a birth date. */
    presumed_dead_after: z.union([z.number().int().positive(), z.literal('never')], { error: 'write a number of years, or `never`' }).default(110),
  })
  .strict();
export type SourceLiving = z.infer<typeof SourceLiving>;

/** `kinlight.yaml`, the file that makes a folder a Kinlight family. */
export const SourceFamily = z
  .object({
    /** The source format version this folder is written in. */
    kinlight: z.literal(SOURCE_FORMAT_VERSION),
    title: z.string().min(1),
    subtitle: z.string().optional(),
    /** A few sentences shown when the family is first opened. Markdown paragraphs. */
    description: z.string().optional(),
    /** The household the layout is hung from. Nothing on screen marks it. */
    anchor: Id.optional(),
    /** The default place for the backdrop before anyone is selected. */
    home: Id.optional(),
    living: SourceLiving.prefault({}),
    date_style: DateStyle.default('day-month-year'),
    /** People offered first, in this order, as stories to start with. */
    start: z.array(Id).optional(),
    /** The order regions are offered in; regions not listed follow by name. */
    regions: z.array(z.string().min(1)).optional(),
    links: z.array(FamilyLink.strict()).optional(),
    /**
     * Several trees in one sky, at least two, in the order they are offered.
     * With this key, `anchor`, `home` and `start` belong to each constellation and may not
     * be set at the top level.
     */
    constellations: z.array(SourceConstellation).min(2, '`constellations` needs at least two; a sky with one tree does not use the key').optional(),
  })
  .strict()
  .refine(
    (family) =>
      !family.constellations ||
      (family.anchor === undefined && family.home === undefined && family.start === undefined),
    {
      message: 'with `constellations`, set `anchor`, `home` and `start` on each constellation, not at the top level',
      path: ['constellations'],
    },
  )
  .superRefine((family, ctx) => {
    const seen = new Set<string>();
    family.constellations?.forEach(({ id }, i) => {
      if (seen.has(id)) ctx.addIssue({ code: 'custom', message: `two constellations have the id \`${id}\`. Give each its own`, path: ['constellations', i, 'id'] });
      seen.add(id);
    });
  });
export type SourceFamily = z.infer<typeof SourceFamily>;
