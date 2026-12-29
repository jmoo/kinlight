import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const UI = join(import.meta.dirname, '../src/ui');

/** Keys other than a list's index, each unique in every bundle that loads. */
const UNIQUE = new Set([
  'Modes.svelte: m.mode', // the viewer's own modes
  'Kinds.svelte: kind', // the viewer's own kinds
  'PlacePanel.svelte: group.label', // two of the viewer's own words
  'Panel.svelte: grade', // out of a Set
  'Explore.svelte: filter.key', // tag, region and place ids, each once by `buildFilters`
  'Chooser.svelte: card.index',
  'Splash.svelte: c.index',
  'OldMaps.svelte: map.key', // place id and the map's index
  'PlacePanel.svelte: map.key',
  'Search.svelte: row.kind === \'more\' ? `more-${row.system}` : `${row.kind}-${row.id}`', // people and places by id
  'GroundExplore.svelte: p.id', // places by id
  'GroundExplore.svelte: u.id',
  'Panel.svelte: p.id',
  'Trail.svelte: id',
  'PlacePanel.svelte: child',
  'PlacePanel.svelte: v.id', // people by id, which `load` refuses to repeat
  'PlacePanel.svelte: person',
  'Options.svelte: p.id',
]);

/** Svelte stops drawing the page at a repeated key, and a family may repeat anything. */
describe('the key of a list on the page', () => {
  it('is the item’s index or something that cannot repeat', () => {
    const doubtful: string[] = [];
    for (const name of readdirSync(UI).filter((f) => f.endsWith('.svelte'))) {
      for (const [, , , index, key] of readFileSync(join(UI, name), 'utf8').matchAll(/\{#each (.+?) as ([^(]+?)(?:, (\w+))? \((.+?)\)\}/g)) {
        if (key !== index && !UNIQUE.has(`${name}: ${key}`)) doubtful.push(`${name}: ${key}`);
      }
    }
    expect(doubtful).toEqual([]);
  });
});
