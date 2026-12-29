import type { BundleData, BundleFamily } from '@kinlight/schema';
import { describe, expect, it } from 'vitest';
import { findFilter } from '../src/core/filters.js';
import type { Loaded } from '../src/core/load.js';
import { buildModel } from '../src/ui/model.js';
import { build, tiny } from './tiny.js';

function loaded(data: BundleData, family: BundleFamily): Loaded {
  return {
    site: {},
    manifest: { kinlight: 'bundle', version: 3, generated: '2026-01-01T00:00:00Z', generator: 'test', data: 'data.json', family, counts: { people: data.people.length, media: 0 } },
    data,
    manifestUrl: 'https://sky.example/bundle/manifest.json',
  };
}

/** Two households joined by a marriage: the Marshes of the Coast and the Thornes of the Uplands. */
function marshAndThorne(): Loaded {
  const data = build(
    {
      ellen: ['f', 'walter', 'ida'],
      walter: ['m'],
      ida: ['f'],
      kit: ['m', 'jack', 'ellen'],
      jack: ['m', 'amos', 'ada'],
      amos: ['m'],
      ada: ['f'],
    },
    [['ellen', 'jack', 'married']],
  );
  const person = (id: string) => data.people.find((p) => p.id === id)!;
  for (const id of ['ellen', 'walter', 'ida', 'kit']) Object.assign(person(id), { constellation: 'marsh', line: 'Marsh', place: 'quay' });
  for (const id of ['jack', 'amos', 'ada']) Object.assign(person(id), { constellation: 'thorne', line: 'Thorne', place: 'mill' });
  person('walter').tags = ['sea'];
  person('ida').tags = ['sea'];
  person('amos').tags = ['war', 'sea'];
  person('kit').living = true;
  data.places = { quay: { name: 'Saltquay', region: 'Coast', kind: 'port' }, mill: { name: 'Millbrook', region: 'Uplands', kind: 'town' } };
  data.tags = { sea: { label: 'At sea', group: 'Lives' }, war: { label: 'The war', group: 'Wars' } };
  return loaded(data, {
    title: 'Marsh and Thorne',
    regions: ['Uplands', 'Coast'],
    constellations: [
      { id: 'marsh', title: 'The Marshes', anchor: 'ellen' },
      { id: 'thorne', title: 'The Thornes', anchor: 'jack' },
    ],
  });
}

const offered = (groups: { label: string; filters: { label: string; ids: ReadonlySet<string> }[] }[]) =>
  groups.map((g) => `${g.label}: ${g.filters.map((f) => `${f.label} ${f.ids.size}`).join(', ')}`);

describe('filters in a sky of several constellations', () => {
  const model = buildModel(marshAndThorne());

  it('offer only the threads, places and lines of each constellation’s own people, counted there', () => {
    expect(offered(model.filters[0]!)).toEqual(['Lives: At sea 2', 'Places: Coast 4', 'Family lines: Marsh 4', 'Now: With us now 1']);
    expect(offered(model.filters[1]!)).toEqual(['Lives: At sea 1', 'Wars: The war 1', 'Places: Uplands 3', 'Family lines: Thorne 3']);
  });

  it('lose a filter the constellation travelled to does not have, and keep one it has', () => {
    expect(findFilter(model.filters[0]!, 'tag:war')).toBeNull();
    expect(findFilter(model.filters[1]!, 'tag:war')?.label).toBe('The war');
    expect([...findFilter(model.filters[1]!, 'tag:sea')!.ids]).toEqual(['amos']);
    expect(findFilter(model.filters[1]!, null)).toBeNull();
  });

  it('still search the whole sky', () => {
    expect(model.search.find('amos')).toEqual(['amos']);
    expect(model.search.find('ellen')).toEqual(['ellen']);
  });
});

describe('filters in a sky without constellations', () => {
  it('are the filters of the whole family, in one list', () => {
    const data = tiny();
    data.people[0]!.tags = ['t'];
    data.people[1]!.tags = ['t'];
    const model = buildModel(loaded(data, { title: 'Tiny' }));
    expect(model.filters).toHaveLength(1);
    expect(offered(model.filters[0]!)).toEqual(['Threads: t 2']);
  });
});
