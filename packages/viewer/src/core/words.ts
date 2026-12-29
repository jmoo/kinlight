import type { PlaceKind } from '@kinlight/schema';

/** How much of a story has come down, in words. Never a judgment of the person. */
export const LIGHT_WORDS = [
  'Only a name has reached us so far.',
  'A name and a few details have reached us so far.',
  'The outline of a life has reached us.',
  'A good part of this story has come down to us.',
  'This story has come down to us in detail.',
] as const;

export const lightWords = (light: number) => LIGHT_WORDS[Math.max(0, Math.min(4, Math.round(light)))]!;

export const EVIDENCE_WORDS = {
  record: { label: 'on record', note: 'An original record states it: a register, census, manifest or gravestone.' },
  published: { label: 'published', note: 'A published history or obituary states it.' },
  inferred: { label: 'inferred', note: 'No record states it outright. It is reasoned from records.' },
  trees: { label: 'family trees only', note: 'Only trees other families have compiled state it. A lead to follow, not yet a record.' },
  family: { label: 'told in the family', note: 'Handed down in the family. No record has been found yet to set beside it.' },
} as const;

export const count = (n: number, one: string, many: string) => `${n.toLocaleString('en')} ${n === 1 ? one : many}`;

const SPELLED = ['Zero', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten'];

/** Words for the choice of constellation offered on a first visit to a sky that has several. */
export const ARRIVAL_WORDS = {
  /** The sentence under the sky's title, for `n` constellations, two or more. */
  share: (n: number) =>
    `${SPELLED[n] ?? n.toLocaleString('en')} families share this sky. Choose one to begin; you can cross to the ${n === 2 ? 'other' : 'others'} at any time.`,
  people: (n: number) => count(n, 'person', 'people'),
  enter: 'Enter',
  remember: 'This device will remember your choice and open there next time.',
  /** Names the list of constellations for a screen reader. */
  list: 'Families in this sky',
} as const;

/** Words for the introduction to Kinlight itself, on the public example site only. */
export const DEMO_WORDS = {
  name: 'Kinlight',
  /** Follows `name`, which is set apart, to make one sentence with it. */
  about:
    'draws a family tree as a night sky. Each star is a person, and it shines brighter the more of their story has come down to us. Beneath the sky lies the land, a map of the places in their lives.',
  example: 'It is open source, made so that any family can build a sky of its own. This one shows an example family, drawn from public sources.',
  guide: 'Read the guide',
  source: 'Source on GitHub',
  own: 'Make a sky for your own family',
  /** Under the family's title, when it offers stories to start with. */
  begin: 'Begin with one of the stories below, or look at the sky and choose any star.',
} as const;

/** Words for finding someone by name. */
export const SEARCH_WORDS = {
  label: 'Find someone',
  placeholder: 'Find someone…',
  results: 'People found',
  none: 'nobody by that name yet',
  /** Before the title of the constellation someone found is in, when it is not the one being visited. */
  in: 'in',
  /** The row that stands for the matches in a constellation the list leaves out. */
  more: (n: number, title: string) => `${n.toLocaleString('en')} more in ${title}`,
  /** In place of `label`, `placeholder`, `results` and `none` when the constellation has a map, whose places are found too. */
  withPlaces: {
    label: 'Find a person or place',
    placeholder: 'Find a person or place…',
    results: 'People and places found',
    none: 'nothing by that name yet',
  },
} as const;

/** Words for the choice of whose eyes the sky is seen through. */
export const VIEW_AS_WORDS = {
  label: 'View as',
  title: 'Pick someone and every star says how it is related to them',
  nobody: 'nobody in particular',
  living: 'With us now',
  others: 'Everyone else',
  /** The one heading when nobody living is offered. */
  everyone: 'Everyone',
} as const;

/** Words for the land: the map of the family's places under the sky, called the ground in code. */
export const GROUND_WORDS = {
  down: 'The land',
  /** The way down on a phone, where the full label does not fit beside the layout switch. */
  downShort: 'Land',
  up: 'The sky',
  /** The first step of the trail, back to the whole ground. */
  whole: 'Whole map',
  places: 'Places',
  /** After the name of a place that has no spot on the map. */
  byName: 'known by name only',
  /** The heading over those places in the ground's Explore list. */
  byNameHeading: 'Known by name only',
  noneOnMap: 'None of their places is on the map.',
  lives: (n: number) => `${count(n, 'life touches', 'lives touch')} this place`,
  home: 'Their place',
  among: 'Among their places',
  within: 'Within',
  inside: 'Places inside it',
  /** The heading over the lives that touch a place inside this one and not this one. */
  livesInside: 'Lives inside it',
  fly: 'Fly to this place',
  web: 'Every path',
  streets: 'Streets',
  oldMaps: 'Old maps',
  /** The slider for how strongly old maps show. */
  strength: 'Strength',
  /** The choice of which of two overlapping old maps shows. */
  onTop: 'On top',
  mapsHere: 'Old maps of this place',
  /** The switch that opens the choice of kinds of place. */
  kinds: 'Kinds',
  kindsLabel: 'Kinds of place',
  /** How many of the ground's kinds are shown, on the switch. */
  kindsShown: (shown: number, of: number) => (shown === of ? 'all' : `${shown} of ${of}`),
  allKinds: 'Show every kind',
  only: 'only',
  onlyLabel: (kind: PlaceKind) => `Show only ${KIND_WORDS[kind].many.toLowerCase()}`,
  /** Before the credits of the streets drawn. */
  streetsCredit: 'Streets:',
  /** Before the title, year and credit of an old map drawn. */
  oldMapCredit: 'Old map:',
  /** After a told place's name, for a screen reader: it has its own story, or pictures and documents. */
  told: (place: { story?: readonly string[] }) => (place.story?.length ? 'has its own story' : 'has its own pictures and papers'),
  /** Unfolds a long story in a place's panel, then folds it again. */
  readOn: 'Read the whole story',
  readLess: 'Show less',
  elsewhere: 'Elsewhere',
  piece: (name: string | undefined) => `${name ?? 'Part of the land'} lies somewhere inside the dotted line.`,
  hint: 'drag to pan · scroll to zoom · click a place · double-click to fly to it',
  noCoast: 'The coastlines could not be loaded, so the places stand on open sea.',
} as const;

/** The name of each kind of place, one and many, as the Guide's table of kinds has them. */
export const KIND_WORDS: Record<PlaceKind, { one: string; many: string }> = {
  town: { one: 'Town', many: 'Towns' },
  city: { one: 'City', many: 'Cities' },
  port: { one: 'Port', many: 'Ports' },
  farm: { one: 'Farm', many: 'Farms' },
  worship: { one: 'Place of worship', many: 'Places of worship' },
  church: { one: 'Church', many: 'Churches' },
  cemetery: { one: 'Cemetery', many: 'Cemeteries' },
  building: { one: 'Building', many: 'Buildings' },
  district: { one: 'District', many: 'Districts' },
  county: { one: 'County', many: 'Counties' },
  sea: { one: 'Sea', many: 'Seas' },
  other: { one: 'Other place', many: 'Other places' },
};
