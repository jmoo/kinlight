import { BundleData, BundleDataReader, type BundlePlace } from '@kinlight/schema';
import { describe, expect, it } from 'vitest';
import { buildGround } from '../src/core/ground.js';
import { type Inline, parseInline } from '../src/core/markdown.js';
import { FOLD_WORDS, nameRank, opening, OPENING_WORDS, placesFor, told } from '../src/core/places.js';

const farm = (fields: Partial<BundlePlace> = {}): BundlePlace => ({ name: 'Hollin Farm', kind: 'farm', lat: 50.8, lon: 0.2, ...fields });
const words = (n: number) => Array.from({ length: n }, (_, i) => `w${i}`).join(' ');

describe('a told place', () => {
  it('is one with a story or with pictures and documents', () => {
    expect(told(farm({ story: ['Built in 1781.'] }))).toBe(true);
    expect(told(farm({ media: [{ kind: 'document', title: 'Deed', url: 'https://example.org/deed' }] }))).toBe(true);
  });

  it('is not one with only a tagline or sources, or nothing', () => {
    expect(told(farm({ tagline: 'A farm.', sources: [{ title: 'Tithe map' }], story: [], media: [] }))).toBe(false);
    expect(told(farm())).toBe(false);
  });

  it('claims its name on a crowded map as if one more life touched it', () => {
    expect(nameRank(2, farm({ story: ['Built in 1781.'] }))).toBe(3);
    expect(nameRank(2, farm())).toBe(2);
  });
});

describe('the opening of a place’s story', () => {
  it('is the whole story when it is short', () => {
    expect(opening([words(100), words(FOLD_WORDS - 100)])).toBe(2);
  });

  it('is the first paragraphs that fit, when the story is long', () => {
    expect(opening([words(40), words(OPENING_WORDS - 40), words(1), words(FOLD_WORDS)])).toBe(2);
  });

  it('is always at least the first paragraph', () => {
    expect(opening([words(OPENING_WORDS + 1), words(FOLD_WORDS)])).toBe(1);
  });

  it('is nothing for no story', () => {
    expect(opening([])).toBe(0);
  });
});

describe('a link in a place’s story', () => {
  it('puts the place on no one’s path and among no one’s places', () => {
    const places = { farm: farm({ story: ['Let to [Ada](person:ada) in 1893.'] }), town: farm({ name: 'Brill', kind: 'town', lat: 51, lon: 0.4 }) };
    const ground = buildGround([{ id: 'ada', name: 'Ada', light: 1, place: 'town' }], places)!;
    expect(ground.paths.get('ada')).toEqual(['town']);
    expect(ground.byId.has('farm')).toBe(false);
  });
});

describe('a hostile place in a bundle', () => {
  const data = (place: Partial<BundlePlace>) => BundleData.safeParse({ people: [], ties: [], places: { farm: farm(place) }, tags: {} });
  const links = (nodes: Inline[]): string[] =>
    nodes.flatMap((n) => (n.type === 'link' ? [n.href, ...links(n.children)] : n.type === 'text' ? [] : links(n.children)));

  it('has its story read as text, with no address but the web’s', () => {
    const story = ['<script>alert(1)</script> <img src=x onerror=alert(1)> [x](javascript:alert(1)) [y](https://example.org/y)'];
    const parsed = data({ story });
    expect(parsed.success).toBe(true);
    const nodes = parseInline(parsed.data!.places.farm!.story![0]!);
    expect(links(nodes)).toEqual(['https://example.org/y']);
    expect(nodes[0]).toEqual({ type: 'text', text: '<script>alert(1)</script> <img src=x onerror=alert(1)> [x](javascript:alert(1)) ' });
  });

  it('is refused when a picture or source links anywhere but the web', () => {
    expect(data({ media: [{ kind: 'photo', title: 'X', url: 'javascript:alert(1)' }] }).success).toBe(false);
    expect(data({ sources: [{ title: 'X', url: 'data:text/html,<script>alert(1)</script>' }] }).success).toBe(false);
  });

  it('is refused when a picture names a path outside the bundle', () => {
    expect(data({ media: [{ kind: 'photo', title: 'X', src: '../secret.jpg' }] }).success).toBe(false);
  });

  it('loses only the address or path that is not safe when the viewer reads it', () => {
    const read = BundleDataReader.parse({
      people: [],
      ties: [],
      tags: {},
      places: { farm: farm({ media: [{ kind: 'photo', title: 'X', url: 'javascript:alert(1)', src: '../secret.jpg' }], sources: [{ title: 'Y', url: 'data:text/html,x' }] }) },
    });
    expect(read.places.farm!.media).toEqual([{ kind: 'photo', title: 'X' }]);
    expect(read.places.farm!.sources).toEqual([{ title: 'Y' }]);
  });
});

describe('a place two constellations share', () => {
  const shared = farm({
    tagline: 'A farm.',
    story: ['Built in 1781.'],
    media: [{ title: 'The gate' }],
    sources: [{ title: 'Tithe map' }],
    constellations: {
      marsh: { tagline: 'Where the Marshes kept bees.', story: ['The Marshes came in 1850.'], media: [{ title: 'Hives' }] },
      thorne: { story: ['The Thornes left in 1849.'], sources: [{ title: 'Thorne letters' }] },
    },
  });
  const seen = (id: string) => placesFor({ farm: shared }, id).farm!;

  it('shows the shared words and then the constellation’s own', () => {
    expect(seen('marsh')).toEqual(farm({ tagline: 'Where the Marshes kept bees.', story: ['Built in 1781.', 'The Marshes came in 1850.'], media: [{ title: 'The gate' }, { title: 'Hives' }], sources: [{ title: 'Tithe map' }] }));
    expect(seen('thorne')).toEqual(farm({ tagline: 'A farm.', story: ['Built in 1781.', 'The Thornes left in 1849.'], media: [{ title: 'The gate' }], sources: [{ title: 'Tithe map' }, { title: 'Thorne letters' }] }));
  });

  it('shows only the shared words to a constellation with none of its own, and in a sky without any', () => {
    for (const id of ['fen', '']) expect(seen(id)).toEqual(farm({ tagline: 'A farm.', story: ['Built in 1781.'], media: [{ title: 'The gate' }], sources: [{ title: 'Tithe map' }] }));
  });
});
