import type { BundlePerson, BundlePlace } from '@kinlight/schema';
import { describe, expect, it } from 'vitest';
import { buildGround } from '../src/core/ground.js';
import { litPlaces } from '../src/core/kinds.js';

describe('dimming places off a chosen person’s path', () => {
  const person = (id: string, fields: Partial<BundlePerson> = {}): BundlePerson => ({ id, name: id, light: 1, ...fields });
  // Invented places: a county holding a town, a church in the town, its churchyard in that, a mill in the town and a farm in the county; a harbor elsewhere.
  const PLACES: Record<string, BundlePlace> = {
    county: { name: 'Marrow County', kind: 'county', lon: 12.5, lat: 48.5 },
    town: { name: 'Ashby Cross', kind: 'town', lon: 12.4, lat: 48.52, within: 'county' },
    church: { name: 'Saint Wenna', kind: 'church', lon: 12.401, lat: 48.521, within: 'town' },
    churchyard: { name: 'Wenna Churchyard', kind: 'cemetery', lon: 12.4012, lat: 48.5212, within: 'church' },
    mill: { name: 'Ashby Mill', kind: 'building', lon: 12.41, lat: 48.515, within: 'town' },
    farm: { name: 'Holloway Farm', kind: 'farm', lon: 12.6, lat: 48.45, within: 'county' },
    harbor: { name: 'Gull Harbor', kind: 'port', lon: -4.2, lat: 50.3 },
  };
  const ground = buildGround(
    [person('ida', { place: 'farm', places: [{ id: 'churchyard' }] }), person('tom', { place: 'harbor', places: [{ id: 'mill' }] })],
    PLACES,
  )!;
  const ida = ground.paths.get('ida')!;

  it('dims nothing while no one is chosen', () => {
    expect(litPlaces(ground, null, null)).toBeNull();
    expect(litPlaces(ground, null, 'harbor')).toBeNull();
  });

  it('lights the places on the path and every place they sit within, at any depth', () => {
    expect([...litPlaces(ground, ida, null)!].sort()).toEqual(['church', 'churchyard', 'county', 'farm', 'town']);
  });

  it('dims a place inside a lit place that holds none of the path', () => {
    expect(litPlaces(ground, ida, null)!.has('mill')).toBe(false);
    expect(litPlaces(ground, ida, null)!.has('harbor')).toBe(false);
  });

  it('lights the place whose panel is open, on the path or not', () => {
    expect(litPlaces(ground, ida, 'harbor')!.has('harbor')).toBe(true);
    expect(litPlaces(ground, ida, 'harbor')!.has('mill')).toBe(false);
  });
});
