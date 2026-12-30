import { describe, expect, it } from 'vitest';
import { afterGroup, aim, closeOnGround, escapeFrom, type GroundChoice, groundPanel, type Open, pickPlace } from '../src/core/choosing.js';

const none: Open = { drawer: false, finding: false, place: false, panel: false, person: false, filter: false };

describe('pressing Escape', () => {
  it('closes a person’s panel first and keeps them chosen', () => {
    expect(escapeFrom({ ...none, panel: true, person: true, filter: true })).toBe('panel');
  });

  it('lets the person go once their panel is closed', () => {
    expect(escapeFrom({ ...none, person: true, filter: true })).toBe('person');
  });

  it('clears the filter only when nobody is chosen', () => {
    expect(escapeFrom({ ...none, filter: true })).toBe('filter');
  });

  it('closes the drawer, then the search field, then a person’s panel, then the place on the land', () => {
    const all: Open = { drawer: true, finding: true, place: true, panel: true, person: true, filter: true };
    expect(escapeFrom(all)).toBe('drawer');
    expect(escapeFrom({ ...all, drawer: false })).toBe('finding');
    expect(escapeFrom({ ...all, drawer: false, finding: false })).toBe('panel');
    expect(escapeFrom({ ...none, place: true, filter: true })).toBe('place');
  });

  it('does nothing when nothing is open', () => {
    expect(escapeFrom(none)).toBeNull();
  });
});

describe('where the sky’s camera turns', () => {
  it('turns to a person whose panel opens', () => {
    expect(aim('ada', true, 0, 0)).toBe('person');
    expect(aim('ada', true, 1, 0)).toBe('person');
  });

  it('stays when the panel closes and the person stays chosen', () => {
    expect(aim('ada', false, 0, 0)).toBeNull();
  });

  it('stays when the person is let go', () => {
    expect(aim(null, false, 0, 0)).toBeNull();
  });

  it('frames the whole constellation on arriving in one with nobody chosen', () => {
    expect(aim(null, false, 1, 0)).toBe('constellation');
    expect(aim(null, false, 0, -1)).toBe('constellation');
  });
});

describe('choosing on the land', () => {
  const nothing: GroundChoice = { place: null, person: null };
  const farm = pickPlace('farm');

  it('shows a place’s panel when a place is chosen', () => {
    expect(farm).toEqual({ place: 'farm', person: null });
    expect(groundPanel(farm)).toBe('place');
  });

  it('shows a chosen person’s story in place of the place’s panel', () => {
    expect(groundPanel({ place: 'farm', person: 'ada' })).toBe('person');
  });

  it('lets the person go on closing their story, and brings the place back', () => {
    const back = closeOnGround({ place: 'farm', person: 'ada' });
    expect(back).toEqual(farm);
    expect(groundPanel(back)).toBe('place');
  });

  it('leaves the open map on closing a story chosen with no place', () => {
    const back = closeOnGround({ place: null, person: 'ada' });
    expect(back).toEqual(nothing);
    expect(groundPanel(back)).toBeNull();
  });

  it('closes a place to the open map', () => {
    expect(closeOnGround(farm)).toEqual(nothing);
  });

  it('lets the person go when a place is chosen, as from a link in their story', () => {
    expect(pickPlace('mill')).toEqual({ place: 'mill', person: null });
  });

  it('shows nothing when nothing is chosen', () => {
    expect(groundPanel(nothing)).toBeNull();
  });
});

describe('turning a group on or off in the sky', () => {
  it('lets a chosen person go when a group is turned on, so that the group is what lights', () => {
    expect(afterGroup('office:president', 'nell-thorne')).toBeNull();
  });

  it('keeps the person when a group is turned off', () => {
    expect(afterGroup(null, 'nell-thorne')).toBe('nell-thorne');
  });

  it('chooses nobody when nobody was chosen', () => {
    expect(afterGroup('office:president', null)).toBeNull();
    expect(afterGroup(null, null)).toBeNull();
  });
});
