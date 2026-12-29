import { describe, expect, it } from 'vitest';
import { cardAddress, CardError, type CardLayout, fitWords, layoutCard, readCard, RULES, typedAddress, wordsFit } from '../src/core/card.js';
import { codeSide, codeVersion, starCode } from '../src/core/starcode.js';

type Size = readonly [width: number, height: number];
const HALF_LETTER: Size = [8.5, 5.5];
const QUARTER_LETTER: Size = [5.5, 4.25];
const A5: Size = [210 / 25.4, 148 / 25.4];
const POSTCARD: Size = [6, 4];
const TABLOID: Size = [17, 11];
const VERSION_5 = codeSide(5);
const outerRight = ({ sky, skyFrame }: CardLayout) => sky.x + sky.width + skyFrame;

describe('a card’s layout', () => {
  it('sets the title at 23 points and the code an inch wide on a half letter, 15 points and 0.9 inches on a quarter', () => {
    const half = layoutCard(...HALF_LETTER, VERSION_5);
    expect([half.type.title, half.type.subtitle, half.type.address, half.code!.side]).toEqual([23, 11, 5, 1]);
    const quarter = layoutCard(...QUARTER_LETTER, VERSION_5);
    expect([quarter.type.title, quarter.type.subtitle, quarter.type.address]).toEqual([15, 8, 4.6]);
    expect(quarter.code!.side).toBeCloseTo(0.9);
  });

  it('sets a size between those two between their measures, and grows with a larger card', () => {
    const { type } = layoutCard(...A5, VERSION_5);
    expect(type.title).toBeGreaterThan(15);
    expect(type.title).toBeLessThan(23);
    expect(layoutCard(...TABLOID, VERSION_5).type.title).toBeCloseTo(46);
  });

  it('lines the code’s outer rule up with the sky’s on the right, at every size', () => {
    for (const size of [HALF_LETTER, QUARTER_LETTER, A5, POSTCARD, TABLOID]) {
      const card = layoutCard(...size, VERSION_5);
      expect(card.code!.x + card.code!.side - card.code!.inset, String(size)).toBeCloseTo(outerRight(card));
    }
  });

  it('never prints a code under 0.9 inches, nor its modules finer than a small card’s', () => {
    for (const size of [HALF_LETTER, QUARTER_LETTER, POSTCARD]) {
      for (const version of [1, 5, 8]) {
        const { side } = layoutCard(...size, codeSide(version)).code!;
        expect(side).toBeGreaterThanOrEqual(0.9 - 1e-9);
        expect(side / codeSide(version)).toBeGreaterThanOrEqual(0.9 / VERSION_5 - 1e-9);
      }
    }
  });

  it('keeps four empty modules between the code and its frame', () => {
    for (const version of [1, 5, 10]) {
      const { side, inset } = layoutCard(...HALF_LETTER, codeSide(version)).code!;
      const module = side / codeSide(version);
      const border = (codeSide(version) - (17 + 4 * version)) / 2;
      expect(border - (inset + RULES.apart + RULES.inner / 2) / module, `version ${version}`).toBeGreaterThan(4);
    }
  });

  it('keeps the words clear of the code, and gives them the whole width without one', () => {
    const { words, code, sky } = layoutCard(...A5, VERSION_5);
    expect(words.x + words.width).toBeLessThan(code!.x);
    const plain = layoutCard(...A5, null);
    expect(plain.code).toBeNull();
    expect(plain.words.width).toBeCloseTo(plain.sky.width);
    expect(plain.sky.height).toBeCloseTo(sky.height);
  });

  it('refuses a card with no room for a sky, or for the code of a long address', () => {
    expect(() => layoutCard(5, 2.5, null)).toThrow(/no room for a sky/);
    expect(() => layoutCard(...QUARTER_LETTER, codeSide(25))).toThrow(/address is too long/);
  });
});

describe('a card’s address', () => {
  it('is the site as written, naming the constellation when there is one', () => {
    expect(cardAddress('https://sky.example.org', '')).toBe('https://sky.example.org');
    expect(cardAddress('https://sky.example.org', 'marsh')).toBe('https://sky.example.org?c=marsh');
    expect(cardAddress('https://example.org/sky/', 'marsh')).toBe('https://example.org/sky/?c=marsh');
  });

  it('is printed as the host, with the path when the site is not at the top', () => {
    expect(typedAddress('https://sky.example.org/')).toEqual({ host: 'sky.example.org', path: '' });
    expect(typedAddress('https://example.org/Our/Sky/')).toEqual({ host: 'example.org', path: '/Our/Sky' });
  });
});

describe('the print page’s address', () => {
  const read = (query: string) => readCard(new URLSearchParams(query));

  it('gives the card’s size, bleed, constellation, site and words', () => {
    expect(read('w=7&h=5&bleed=0.125&c=marsh&url=https://sky.example.org&title=The+Marshes&subtitle=')).toEqual({
      width: 7,
      height: 5,
      bleed: 0.125,
      constellation: 'marsh',
      url: 'https://sky.example.org',
      title: 'The Marshes',
      subtitle: '',
    });
    expect(read('w=7&h=5&url=HTTPS://Sky.Example.org:8443/x').url).toBe('https://sky.example.org:8443/x');
    expect(read('w=7&h=5')).toMatchObject({ bleed: 0, constellation: null, url: null, title: null, subtitle: null });
  });

  it('is refused without a size, or with a site that is not a web address', () => {
    for (const query of ['', 'w=7', 'w=7&h=abc', 'w=7&h=-5', 'w=7&h=5&bleed=-1', 'w=7&h=5&url=javascript:alert(1)', 'w=7&h=5&url=https://a.example/?c=x']) {
      expect(() => read(query), query).toThrow(CardError);
    }
  });

  it('is refused for a card larger than any the command makes', () => {
    for (const query of ['w=24.01&h=5', 'w=7&h=100000', 'w=7&h=5&bleed=1.01']) expect(() => read(query), query).toThrow(/can be at most/);
    expect(read('w=24&h=24&bleed=1')).toMatchObject({ width: 24, height: 24, bleed: 1 });
  });
});

describe('the star code', () => {
  it('uses the highest error correction: a version 5 code holds 44 characters and no more', () => {
    expect(codeVersion('a'.repeat(44))).toBe(5);
    expect(codeVersion('a'.repeat(45))).toBe(6);
  });

  it('draws the same stars every time, and can be held to a larger version so two codes match', () => {
    const short = 'https://sky.example.org';
    expect(starCode(short, 5)).toEqual(starCode(short, 5));
    expect(starCode(short, 5).side).toBe(starCode('https://sky.example.org?c=the-marshes', 5).side);
  });

  it('rings each corner, and each alignment mark where the QR standard puts it', () => {
    const at = (version: number) => starCode('a', version).rings.filter((ring) => ring.r === 2).map((ring) => [ring.x - 6.7, ring.y - 6.7].map(Math.round));
    expect(starCode('a', 1).rings.map((ring) => ring.r)).toEqual([3, 3, 3]);
    expect(at(1)).toEqual([]);
    expect(at(5)).toEqual([[30, 30]]);
    expect(at(7)).toEqual([[22, 6], [6, 22], [22, 22], [38, 22], [22, 38], [38, 38]]);
  });

  it('says so when an address is too long for any code', () => {
    expect(() => codeVersion('a'.repeat(4000))).toThrow(CardError);
  });
});

describe('the words of a card', () => {
  const title = { scrollWidth: 300, clientWidth: 400 };

  it('fit when neither line runs past its room and both are no taller than theirs', () => {
    expect(wordsFit([title, { scrollWidth: 400, clientWidth: 400 }], 60, 60)).toBe(true);
    expect(wordsFit([title], 61, 60)).toBe(false);
  });

  it('do not fit when the subtitle runs on over the code, as one long word does', () => {
    expect(wordsFit([title, { scrollWidth: 620, clientWidth: 400 }], 30, 60)).toBe(false);
  });

  /** Lines of type in a space 400 pixels wide and 60 tall, as wide as given at their usual size, and the sizes they are then tried at. */
  const setting = (...widths: number[]) => {
    const words = { offsetHeight: 40, children: widths.map((scrollWidth) => ({ scrollWidth, clientWidth: 400 })), parentElement: { clientHeight: 60 } };
    const sizes: number[] = [];
    const resize = async (size: number) => {
      sizes.push(size);
      words.children.forEach((line, i) => (line.scrollWidth = widths[i]! * size));
    };
    return { sizes, fitted: fitWords(words, resize) };
  };

  it('are set smaller until both fit, the subtitle as well as the title', async () => {
    for (const widths of [[500, 100], [100, 500]]) {
      const { sizes, fitted } = setting(...widths);
      await fitted;
      expect([sizes[0], sizes.at(-1)], String(widths)).toEqual([1, expect.closeTo(0.8, 6)]);
    }
  });

  it('are refused when either is still too long at the smallest size', async () => {
    for (const widths of [[1100], [1100, 100], [100, 1100]]) await expect(setting(...widths).fitted, String(widths)).rejects.toThrow(/title and subtitle are too long/);
  });
});
