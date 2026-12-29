import type { BundleData, BundlePerson, BundleTie, Sex, TieKind } from '@kinlight/schema';

type Spec = [sex: Sex | '', father?: string, mother?: string];

/** A family built from `id: [sex, father, mother]`, named after each person's id. A tie of `former` is a marriage that ended in divorce. */
export function build(specs: Record<string, Spec>, ties: [string, string, TieKind | 'former'][] = []): BundleData {
  const people = Object.entries(specs).map(([id, [sex, father, mother]]) => {
    const p: BundlePerson = { id, name: id.replace(/-/g, ' '), light: 1 };
    if (sex) p.sex = sex;
    if (father || mother) p.parents = [...(father ? [{ id: father, slot: 'father' as const }] : []), ...(mother ? [{ id: mother, slot: 'mother' as const }] : [])];
    return p;
  });
  return {
    people,
    ties: ties.map(([a, b, kind]): BundleTie => ({ ...(a < b ? { a, b } : { a: b, b: a }), ...(kind === 'former' ? { kind: 'married', ended: 'divorce' } : { kind }) })),
    places: {},
    tags: {},
  };
}

/** A household with relatives of most kinds, seen from `me`. */
export function tiny(): BundleData {
  return build(
    {
      me: ['m', 'dad', 'mum'],
      dad: ['m', 'grandpa', 'grandma'],
      mum: ['f', 'mgrandpa', 'mgrandma'],
      grandpa: ['m', 'ggpa', 'ggma'],
      grandma: ['f'],
      mgrandpa: ['m'],
      mgrandma: ['f'],
      ggpa: ['m', 'gggpa', 'gggma'],
      ggma: ['f'],
      gggpa: ['m', 'g4pa'],
      gggma: ['f'],
      g4pa: ['', 'g5pa'],
      g5pa: ['m', undefined, 'g6ma'],
      g6ma: ['f'],
      sister: ['f', 'dad', 'mum'],
      'sib-x': ['', 'dad', 'mum'],
      'dads-ex': ['f'],
      halfbro: ['m', 'dad', 'dads-ex'],
      aunt: ['f', 'grandpa', 'grandma'],
      'aunts-husband': ['m', 'mgrandpa', 'mgrandma'],
      cousin: ['f', 'aunts-husband', 'aunt'],
      'cousins-husband': ['m'],
      'cousin-kid': ['m', 'cousins-husband', 'cousin'],
      'cousin-gkid': ['', 'cousin-kid'],
      'great-uncle': ['m', 'ggpa', 'ggma'],
      'great-uncles-wife': ['f'],
      'gu-son': ['m', 'great-uncle', 'great-uncles-wife'],
      'gu-grandson': ['m', 'gu-son'],
      'gp-sib': ['', 'ggpa', 'ggma'],
      'gp-sibs-husband': ['m'],
      'gg-aunt': ['f', 'gggpa', 'gggma'],
      'gga-kid': ['m', undefined, 'gg-aunt'],
      'gga-grandkid': ['f', 'gga-kid'],
      'gga-ggkid': ['m', undefined, 'gga-grandkid'],
      'grandpas-second': ['f'],
      'half-aunt': ['f', 'grandpa', 'grandpas-second'],
      'half-cousin': ['m', undefined, 'half-aunt'],
      wife: ['f', undefined, 'wifes-mother'],
      'wifes-mother': ['f', undefined, 'wifes-grandma'],
      'wifes-grandma': ['f'],
      'wifes-brother': ['m', undefined, 'wifes-mother'],
      'wifes-son': ['m', undefined, 'wife'],
      son: ['m', 'me', 'wife'],
      'daughter-in-law': ['f'],
      granddaughter: ['f', 'son', 'daughter-in-law'],
      ggchild: ['', undefined, 'granddaughter'],
      'sisters-husband': ['m'],
      nephew: ['m', 'sisters-husband', 'sister'],
      grandniece: ['f', 'nephew'],
      'nephew-x': ['', 'sisters-husband', 'sister'],
      stepdad: ['m'],
      'stepdads-ex': ['f'],
      stepsis: ['f', 'stepdad', 'stepdads-ex'],
      fiancee: ['f'],
      stranger: ['m'],
    },
    [
      ['dad', 'mum', 'married'],
      ['dad', 'dads-ex', 'former'],
      ['grandpa', 'grandma', 'married'],
      ['mgrandpa', 'mgrandma', 'married'],
      ['ggpa', 'ggma', 'married'],
      ['aunt', 'aunts-husband', 'married'],
      ['great-uncle', 'great-uncles-wife', 'married'],
      ['me', 'wife', 'married'],
      ['son', 'daughter-in-law', 'married'],
      ['cousin', 'cousins-husband', 'married'],
      ['sister', 'sisters-husband', 'married'],
      ['mum', 'stepdad', 'married'],
      ['gp-sib', 'gp-sibs-husband', 'married'],
      ['halfbro', 'fiancee', 'engaged'],
    ],
  );
}

/** `me`'s family with people raised by others, as `ward: [carer, kind]` pairs. */
export function cared(): BundleData {
  const data = build(
    {
      me: ['m', 'dad', 'mum'],
      dad: ['m', 'grandpa', 'grandma'],
      mum: ['f'],
      grandpa: ['m', 'ggpa', 'ggma'],
      grandma: ['f'],
      ggpa: ['m'],
      ggma: ['f'],
      'great-uncle': ['m', 'ggpa', 'ggma'],
      son: ['m', 'me'],
      niece: ['f', 'brother'],
      brother: ['m', 'dad', 'mum'],
      warden: ['f'],
      'co-ward': ['m'],
      'grandmas-guardian': ['m'],
      'grandmas-ward': ['f'],
      'grandmas-wards-ward': ['m'],
      'dads-foster-mother': ['f'],
      'foster-kid': ['m'],
      adopter: ['f'],
      adoptee: ['m'],
      fosterer: [''],
      fostered: ['f'],
      stepper: ['m'],
      stepkid: [''],
    },
  );
  const raise = (ward: string, carer: string, kind: 'guardian' | 'adoptive' | 'foster' | 'step') => {
    const p = data.people.find((x) => x.id === ward)!;
    (p.raisedBy ??= []).push({ id: carer, kind });
  };
  raise('me', 'great-uncle', 'guardian');
  raise('niece', 'me', 'guardian');
  raise('me', 'warden', 'guardian');
  raise('co-ward', 'warden', 'guardian');
  raise('grandma', 'grandmas-guardian', 'guardian');
  raise('grandmas-ward', 'grandma', 'guardian');
  raise('grandmas-wards-ward', 'grandmas-ward', 'guardian');
  raise('dad', 'dads-foster-mother', 'foster');
  raise('foster-kid', 'dads-foster-mother', 'foster');
  raise('adoptee', 'adopter', 'adoptive');
  raise('fostered', 'fosterer', 'foster');
  raise('stepkid', 'stepper', 'step');
  return data;
}
