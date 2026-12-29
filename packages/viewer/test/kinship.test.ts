import { describe, expect, it } from 'vitest';
import type { BundleTie } from '@kinlight/schema';
import { Family } from '../src/core/family.js';
import { bloodPhrase, greats, introduce, Kinship } from '../src/core/kinship.js';
import { kinChips } from '../src/ui/people.js';
import { build, cared, tiny } from './tiny.js';

const family = new Family(tiny());
const kin = new Kinship(family);
const from = (you: string) => (other: string) => kin.describe(you, other);

describe('kinship from one person', () => {
  const me = from('me');

  it('names the direct line to many generations', () => {
    expect(me('me')).toBe('that’s you');
    expect(me('dad')).toBe('your father');
    expect(me('mum')).toBe('your mother');
    expect(me('grandpa')).toBe('your grandfather');
    expect(me('ggpa')).toBe('your great-grandfather');
    expect(me('gggpa')).toBe('your great-great-grandfather');
    expect(me('g4pa')).toBe('your 3rd great-grandparent');
    expect(me('g5pa')).toBe('your 4th great-grandfather');
    expect(me('g6ma')).toBe('your 5th great-grandmother');
    expect(me('son')).toBe('your son');
    expect(me('granddaughter')).toBe('your granddaughter');
    expect(me('ggchild')).toBe('your great-grandchild');
  });

  it('names siblings, half-siblings and their children', () => {
    expect(me('sister')).toBe('your sister');
    expect(me('sib-x')).toBe('your sibling');
    expect(me('halfbro')).toBe('your half-brother');
    expect(me('nephew')).toBe('your nephew');
    expect(me('grandniece')).toBe('your great-niece');
    expect(me('nephew-x')).toBe('child of your sibling');
  });

  it('names aunts and uncles to great-great', () => {
    expect(me('aunt')).toBe('your aunt');
    expect(me('great-uncle')).toBe('your great-uncle');
    expect(me('gg-aunt')).toBe('your great-great-aunt');
    expect(me('half-aunt')).toBe('your half-aunt');
    expect(me('gp-sib')).toBe('sibling of your grandparent');
  });

  it('names cousins of every degree and removal', () => {
    expect(me('cousin')).toBe('your first cousin');
    expect(me('cousin-kid')).toBe('your first cousin once removed');
    expect(me('cousin-gkid')).toBe('your first cousin twice removed');
    expect(me('gu-son')).toBe('your first cousin once removed');
    expect(me('gu-grandson')).toBe('your second cousin');
    expect(me('gga-kid')).toBe('your first cousin twice removed');
    expect(me('gga-grandkid')).toBe('your second cousin once removed');
    expect(me('gga-ggkid')).toBe('your third cousin');
    expect(me('half-cousin')).toBe('your half first cousin');
  });

  it('names the closest of two relationships', () => {
    // The aunt's husband is also the mother's brother, so the cousin is a double first cousin.
    expect(me('aunts-husband')).toBe('your uncle');
    expect(me('cousin')).toBe('your first cousin');
  });

  it('names in-laws by one marriage', () => {
    expect(me('wife')).toBe('your wife');
    expect(me('great-uncles-wife')).toBe('wife of your great-uncle');
    expect(me('cousins-husband')).toBe('husband of your first cousin');
    expect(me('sisters-husband')).toBe('your brother-in-law');
    expect(me('daughter-in-law')).toBe('your daughter-in-law');
    expect(me('wifes-mother')).toBe('your mother-in-law');
    expect(me('wifes-brother')).toBe('your brother-in-law');
    expect(me('wifes-grandma')).toBe('your wife’s grandmother');
    expect(me('gp-sibs-husband')).toBe('husband of a sibling of your grandparent');
    expect(me('fiancee')).toBe('fiancée of your half-brother');
  });

  it('names a parent’s former wife by the child they share', () => {
    expect(me('dads-ex')).toBe('mother of your half-brother');
  });

  it('names step relations', () => {
    expect(me('stepdad')).toBe('your stepfather');
    expect(me('wifes-son')).toBe('your stepson');
    expect(me('stepsis')).toBe('your stepsister');
  });

  it('says nothing when there is no relation in the bundle', () => {
    expect(me('stranger')).toBeNull();
    expect(me('stepdads-ex')).toBeNull();
    expect(me('nobody-by-that-id')).toBeNull();
  });
});

describe('kinship through people who only share a child', () => {
  const data = build(
    {
      me: ['m', 'dad', 'mum'],
      dad: ['m'],
      mum: ['f'],
      brother: ['m', 'dad', 'mum'],
      ada: ['f', 'adas-father'],
      'adas-father': ['m'],
      'adas-sister': ['f', 'adas-father'],
      'adas-son': ['m', undefined, 'ada'],
      nephew: ['m', 'brother', 'ada'],
      bea: ['f', 'beas-father'],
      'beas-father': ['m'],
      'beas-son': ['m', 'cy', 'bea'],
      kid: ['f', 'me', 'bea'],
      nan: [''],
      half: ['f', 'dad', 'nan'],
      'nans-kid': ['f', undefined, 'nan'],
      cy: ['m'],
      'cys-kid': ['f', 'cy'],
    },
    [['mum', 'cy', 'partner']],
  );
  data.ties.push({ a: 'adas-sister', b: 'me' });
  const f = new Family(data);
  const kin = new Kinship(f);
  const me = (other: string) => kin.describe('me', other);

  it('names each by the child, never as a couple', () => {
    expect(me('bea')).toBe('mother of your daughter');
    expect(kin.describe('bea', 'me')).toBe('father of your daughter');
    expect(me('nan')).toBe('parent of your half-sister');
    expect(kin.describe('mum', 'dad')).toBe('father of your children');
  });

  it('names their relatives by the child too, never as in-laws or step-relations', () => {
    expect(me('beas-father')).toBe('your daughter’s grandfather');
    expect(me('beas-son')).toBe('your daughter’s half-brother');
    expect(kin.describe('kid', 'nephew')).toBe('your first cousin');
    expect(kin.describe('mum', 'nans-kid')).toBeNull();
    expect(kin.describe('beas-father', 'me')).toBe('father of your granddaughter');
    expect(me('nans-kid')).toBeNull();
  });

  it('says partner for a tie of no stated kind, and claims no more through one', () => {
    expect(me('adas-sister')).toBe('your partner');
    expect(me('adas-father')).toBe('your partner’s father');
    expect(me('cy')).toBe('partner of your mother');
    expect(me('cys-kid')).toBe('daughter of your mother’s partner');
  });

  it('says that a tie is over, and calls no one an in-law through it', () => {
    const parted = new Kinship(new Family(build({ me: ['f'], ex: ['m', 'pa'], pa: ['m'], kid: ['m', 'ex', 'me'] }, [['me', 'ex', 'former']])));
    expect(parted.describe('me', 'ex')).toBe('your former husband');
    expect(parted.describe('me', 'pa')).toBe('your son’s grandfather');
    const widowed = build({ me: ['f'], ex: ['m', 'pa'], pa: ['m'] });
    widowed.ties.push({ a: 'ex', b: 'me', kind: 'married', ended: 'death' });
    expect(new Kinship(new Family(widowed)).describe('me', 'ex')).toBe('your husband');
    expect(new Kinship(new Family(widowed)).describe('me', 'pa')).toBe('your father-in-law');
  });

  it('introduces them by their child', () => {
    expect(introduce(f, f.get('bea')!)).toBe('daughter of beas father');
    expect(introduce(f, f.get('nan')!)).toBe('parent of half');
    expect(introduce(f, f.get('cy')!)).toBe('partner of mum');
  });
});

describe('someone you are tied to who is also your blood relative', () => {
  /** Ivy and Ned, whose fathers are brothers, with a tie between them. */
  const cousins = (tie: Partial<BundleTie>, more: Parameters<typeof build>[0] = {}) => {
    const data = build({ ivy: ['f', 'al'], ned: ['m', 'ben'], al: ['m', 'gus'], ben: ['m', 'gus'], gus: ['m', 'eli'], eli: ['m'], ...more });
    data.ties.push({ a: 'ivy', b: 'ned', ...tie });
    return data;
  };
  const seen = (tie: Partial<BundleTie>) => new Kinship(new Family(cousins(tie)));

  it('is named by the tie first, whatever it is', () => {
    expect(seen({ kind: 'married' }).describe('ivy', 'ned')).toBe('your husband and first cousin');
    expect(seen({ kind: 'married' }).describe('ned', 'ivy')).toBe('your wife and first cousin');
    expect(seen({ kind: 'engaged' }).describe('ivy', 'ned')).toBe('your fiancé and first cousin');
    expect(seen({}).describe('ivy', 'ned')).toBe('your partner and first cousin');
  });

  it('is Franklin to Eleanor Roosevelt, and Eleanor to Franklin', () => {
    const data = build(
      {
        nicholas: ['m'],
        'jacobus-1692': ['m', 'nicholas'],
        isaac: ['m', 'jacobus-1692'],
        'james-1760': ['m', 'isaac'],
        'isaac-1790': ['m', 'james-1760'],
        james: ['m', 'isaac-1790'],
        franklin: ['m', 'james'],
        johannes: ['m', 'nicholas'],
        'jacobus-1724': ['m', 'johannes'],
        'james-1759': ['m', 'jacobus-1724'],
        cornelius: ['m', 'james-1759'],
        'theodore-senior': ['m', 'cornelius'],
        elliott: ['m', 'theodore-senior'],
        eleanor: ['f', 'elliott'],
      },
      [['eleanor', 'franklin', 'married']],
    );
    const kin = new Kinship(new Family(data));
    expect(kin.describe('eleanor', 'franklin')).toBe('your husband and fifth cousin once removed');
    expect(kin.describe('franklin', 'eleanor')).toBe('your wife and fifth cousin once removed');
  });

  it('is still a cousin when the tie is over', () => {
    expect(seen({ kind: 'married', ended: 'divorce' }).describe('ivy', 'ned')).toBe('your former husband, also your first cousin');
  });

  it('is named by the tie alone where the blood does not follow "your"', () => {
    const data = build({ ivy: ['f', 'al'], al: ['m', 'gus'], gus: ['m', 'eli'], eli: ['m'], sam: ['', 'eli'] }, [['ivy', 'sam', 'married']]);
    const kin = new Kinship(new Family(data));
    expect(kin.describe('ivy', 'sam')).toBe('your spouse');
    expect(kin.through('ivy', 'sam')).toBeNull();
  });

  it('is named by the tie alone to someone they are not kin to', () => {
    const data = cousins({ kind: 'married' });
    data.people.push({ id: 'ward', name: 'Ward', light: 1, sex: 'f', raisedBy: [{ id: 'ned', kind: 'guardian' }] });
    expect(new Kinship(new Family(data)).describe('ivy', 'ward')).toBe('ward of your husband');
  });

  it('keeps the blood relationship of two people who only share a child', () => {
    const data = cousins({}, { kit: ['f', 'ned', 'ivy'] });
    data.ties = [];
    expect(new Kinship(new Family(data)).describe('ivy', 'ned')).toBe('your first cousin');
  });
});

describe('a tie with a last date that does not say how it ended', () => {
  const tied = (tie: Partial<BundleTie>) => {
    const data = build({ ivy: ['f'], ned: ['m'] });
    data.ties.push({ a: 'ivy', b: 'ned', kind: 'married', ...tie });
    return new Family(data);
  };

  it('is over, as the format counts it', () => {
    const family = tied({ from: { year: 1890 }, to: { year: 1900 } });
    expect(new Kinship(family).describe('ivy', 'ned')).toBe('your former husband');
    expect(introduce(family, family.get('ivy')!)).toBe('');
  });

  it('is not over when it lasted until a death', () => {
    expect(new Kinship(tied({ ended: 'death', to: { year: 1900 } })).describe('ivy', 'ned')).toBe('your husband');
  });
});

describe('introducing someone by their partners', () => {
  const people = { ann: ['f'], bo: ['m'], cy: ['m'], dan: ['m'] } satisfies Parameters<typeof build>[0];
  const ann = (ties: BundleTie[], born: Record<string, number> = {}) => {
    const data = build(people);
    data.ties = ties;
    for (const p of data.people) if (born[p.id]) p.born = { year: born[p.id]! };
    const family = new Family(data);
    return introduce(family, family.get('ann')!);
  };

  it('puts them in the order of the ties, not of their births or dates', () => {
    const born = { cy: 1850, bo: 1870 };
    expect(ann([{ a: 'ann', b: 'bo', kind: 'married', from: { year: 1890 } }, { a: 'ann', b: 'cy', kind: 'married', from: { year: 1900 } }], born)).toBe('married bo, then cy');
    expect(ann([{ a: 'ann', b: 'bo', kind: 'married', from: { year: 1900 } }, { a: 'ann', b: 'cy', kind: 'married', from: { year: 1890 } }], born)).toBe('married bo, then cy');
    expect(ann([{ a: 'ann', b: 'bo', kind: 'married' }, { a: 'ann', b: 'cy', kind: 'married' }], born)).toBe('married bo, then cy');
  });

  it('keeps a tie with no date where it is listed', () => {
    expect(
      ann([
        { a: 'ann', b: 'bo', kind: 'married', from: { year: 1900 } },
        { a: 'ann', b: 'cy', kind: 'married' },
        { a: 'ann', b: 'dan', kind: 'married', from: { year: 1890 } },
      ]),
    ).toBe('married bo, then cy, then dan');
  });

  it('keeps the order of the ties when their dates overlap, and puts who only shares a child last', () => {
    const chips = (ties: BundleTie[]) => {
      const data = build({ ...people, eli: ['m'], kit: ['f', 'eli', 'ann'] });
      data.ties = ties;
      return kinChips(new Family(data), 'ann').partners.map(({ id }) => id);
    };
    const about: BundleTie['from'] = { year: 1900, qualifier: 'about' };
    for (const [x, y] of [[{ year: 1921 }, { year: 1921, month: 6 }], [about, { year: 1895 }]]) {
      for (const [first, second] of [[x, y], [y, x]]) {
        const ties: BundleTie[] = [{ a: 'ann', b: 'cy', kind: 'married', from: first }, { a: 'ann', b: 'bo', kind: 'married', from: second }];
        expect(ann(ties), JSON.stringify(ties)).toBe('married cy, then bo');
        expect(chips(ties), JSON.stringify(ties)).toEqual(['cy', 'bo', 'eli']);
      }
    }
  });

  it('gives each tie its own word when they differ', () => {
    expect(
      ann([
        { a: 'ann', b: 'bo', kind: 'married' },
        { a: 'ann', b: 'cy', kind: 'partner' },
        { a: 'ann', b: 'dan', kind: 'engaged' },
      ]),
    ).toBe('married bo, then partner of cy, then engaged to dan');
  });
});

describe('kinship seen from the other side', () => {
  it('turns round', () => {
    expect(from('cousin-gkid')('me')).toBe('your first cousin twice removed');
    expect(from('ggchild')('me')).toBe('your great-grandfather');
    expect(from('grandniece')('me')).toBe('your great-uncle');
    expect(from('sisters-husband')('me')).toBe('your brother-in-law');
    expect(from('wife')('wifes-grandma')).toBe('your grandmother');
    expect(from('great-uncles-wife')('me')).toBe('your husband’s great-nephew');
  });
});

describe('words', () => {
  it('counts greats', () => {
    expect(greats(0, 'grandmother')).toBe('grandmother');
    expect(greats(2, 'aunt')).toBe('great-great-aunt');
    expect(greats(11, 'grandfather')).toBe('11th great-grandfather');
    expect(greats(21, 'grandfather')).toBe('21st great-grandfather');
  });

  it('removes cousins any number of times', () => {
    expect(bloodPhrase({ up: 8, down: 3, half: false }, 'f', 'your')).toBe('your second cousin 5 times removed');
    expect(bloodPhrase({ up: 13, down: 13, half: false }, 'm', 'your')).toBe('your 12th cousin');
    expect(bloodPhrase({ up: 5, down: 1, half: false }, undefined, 'your')).toBe('sibling of your great-great-grandparent');
    expect(bloodPhrase({ up: 1, down: 4, half: true }, undefined, 'your')).toBe('great-grandchild of your half-sibling');
  });

  it('introduces someone with no stated relation', () => {
    expect(introduce(family, family.get('son')!)).toBe('son of me & wife');
    expect(introduce(family, family.get('cousins-husband')!)).toBe('married cousin');
    expect(introduce(family, family.get('stranger')!)).toBe('');
    const held = new Family(build({ kid: ['f', undefined, 'gap'], gap: [''] }));
    held.get('gap')!.placeholder = true;
    expect(introduce(held, held.get('gap')!)).toBe('a place held open');
    expect(introduce(held, held.get('kid')!)).toBe('');
  });
});

describe('kinship through care', () => {
  const care = new Kinship(new Family(cared()));
  const from = (you: string) => (other: string) => care.describe(you, other);

  it('names blood first and adds the care when it runs directly between the two', () => {
    expect(from('me')('great-uncle')).toBe('your great-uncle, who raised you');
    expect(from('great-uncle')('me')).toBe('your great-nephew, whom you raised');
    expect(from('me')('niece')).toBe('your niece, whom you raised');
    expect(from('niece')('me')).toBe('your uncle, who raised you');
  });

  it('leaves the care out when it is not between the two', () => {
    expect(from('son')('great-uncle')).toBe('your great-great-uncle');
    expect(from('dad')('niece')).toBe('your granddaughter');
  });

  it('names a direct carer or ward by kind and sex, and never calls a guardian a parent', () => {
    expect(from('me')('warden')).toBe('your guardian');
    expect(from('warden')('me')).toBe('your ward');
    expect(from('adoptee')('adopter')).toBe('your adoptive mother');
    expect(from('adopter')('adoptee')).toBe('your adopted son');
    expect(from('fostered')('fosterer')).toBe('your foster parent');
    expect(from('fosterer')('fostered')).toBe('your foster daughter');
    expect(from('stepkid')('stepper')).toBe('your stepfather');
    expect(from('stepper')('stepkid')).toBe('your stepchild');
  });

  it('names one care link beyond a relative from that relative', () => {
    expect(from('me')('grandmas-guardian')).toBe('guardian of your grandmother');
    expect(from('me')('grandmas-ward')).toBe('ward of your grandmother');
    expect(from('me')('dads-foster-mother')).toBe('foster mother of your father');
    expect(from('son')('dads-foster-mother')).toBe('foster mother of your grandfather');
  });

  it('names people brought up by the same carer as raised together', () => {
    expect(from('me')('foster-kid')).toBe('raised with your father');
    expect(from('me')('co-ward')).toBe('raised with you');
    expect(from('co-ward')('me')).toBe('raised with you');
  });

  it('says nothing two care links away', () => {
    expect(from('me')('grandmas-wards-ward')).toBeNull();
    expect(from('co-ward')('dad')).toBeNull();
    expect(from('adopter')('fosterer')).toBeNull();
  });

  it('introduces someone known only through care', () => {
    const f = new Family(cared());
    expect(introduce(f, f.get('co-ward')!)).toBe('raised by warden');
    expect(introduce(f, f.get('warden')!)).toBe('raised co ward & me');
  });
});
