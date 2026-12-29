import { describe, expect, it } from 'vitest';
import { Family } from '../src/core/family.js';
import { personName, placeName } from '../src/core/names.js';
import { Search } from '../src/core/search.js';
import { build } from './tiny.js';

describe('which form of a person’s name shows where', () => {
  const ivy = { name: 'Ivy Margaret Calloway Thorne', short: 'Ivy Calloway Thorne', brief: 'Ivy Thorne' };

  it('shows the full name as the story’s title and in the hover preview', () => {
    expect(personName(ivy, 'full')).toBe('Ivy Margaret Calloway Thorne');
  });

  it('shows the short name beside a star and in search results', () => {
    expect(personName(ivy, 'star')).toBe('Ivy Calloway Thorne');
  });

  it('shows the brief name where names are crowded', () => {
    expect(personName(ivy, 'crowded')).toBe('Ivy Thorne');
  });

  it('falls back from brief to short to the full name', () => {
    expect(personName({ name: 'Ivy Margaret Calloway Thorne', short: 'Ivy Thorne' }, 'crowded')).toBe('Ivy Thorne');
    expect(personName({ name: 'Ivy Thorne' }, 'crowded')).toBe('Ivy Thorne');
    expect(personName({ name: 'Ivy Thorne' }, 'star')).toBe('Ivy Thorne');
  });

  it('never shows the brief name beside a star while names are chosen automatically', () => {
    expect(personName({ name: 'Ivy Margaret Thorne', brief: 'Ivy' }, 'star')).toBe('Ivy Margaret Thorne');
  });
});

describe('which form of a place’s name shows where', () => {
  const mill = { name: 'Fallowmere Mill, Upper Fallowmere', short: 'Fallowmere Mill' };

  it('labels the place on the map and in the trail by its short name', () => {
    expect(placeName(mill, 'map')).toBe('Fallowmere Mill');
  });

  it('keeps the full name for the place’s title, lists and links', () => {
    expect(placeName(mill, 'full')).toBe('Fallowmere Mill, Upper Fallowmere');
  });

  it('labels a place with no short name by its name', () => {
    expect(placeName({ name: 'Upper Fallowmere' }, 'map')).toBe('Upper Fallowmere');
  });
});

describe('the family’s names for a person', () => {
  const data = build({ 'ivy-thorne': ['f'], 'tom-thorne': ['m'] });
  const ivy = data.people[0]!;
  ivy.name = 'Ivy Margaret Calloway Thorne';
  ivy.short = 'Ivy Calloway Thorne';
  ivy.brief = 'Ivy Thorne';
  const family = new Family(data);

  it('gives the short name and the brief name by id, and nothing for an unknown id', () => {
    expect(family.shortName('ivy-thorne')).toBe('Ivy Calloway Thorne');
    expect(family.briefName('ivy-thorne')).toBe('Ivy Thorne');
    expect(family.briefName('tom-thorne')).toBe('tom thorne');
    expect(family.briefName('nobody')).toBe('');
  });

  it('finds a person by their brief name', () => {
    const only = build({ 'nan-hollis': ['f'] });
    only.people[0]!.name = 'Agnes Hollis';
    only.people[0]!.brief = 'Nan';
    expect(new Search(new Family(only)).find('nan')).toEqual(['nan-hollis']);
  });
});
