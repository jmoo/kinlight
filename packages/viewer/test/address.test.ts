import { describe, expect, it } from 'vitest';
import { type Here, nextStep, Recorder, readSpot, resolve, type Spot, type Step, type World, writeSpot } from '../src/core/address.js';

const world: World = {
  constellations: ['marsh', 'thorne', 'fen'],
  systemOf: (id) => ({ ellen: 0, jack: 1, ada: 2 })[id] ?? null,
  placesOn: (system) => new Set([['thornbury-farm', 'ely'], ['harwich'], []][system]),
};

const sky = (system: number, person: string | null = null): Here => ({ system, person, ground: false, place: null });
const land = (system: number, person: string | null = null, place: string | null = null): Here => ({ system, person, ground: true, place });
const spot = (patch: Partial<Spot>): Spot => ({ c: null, p: null, ground: false, at: null, ...patch });

/** A viewer that makes each step at once, as a settled move leaves it. */
function make(here: Here, step: Step): Here {
  switch (step.kind) {
    case 'travel':
      return { system: step.system, person: step.person, ground: here.ground && world.placesOn(step.system).size > 0, place: null };
    case 'down':
      return { ...here, ground: true, person: step.place ? step.person : here.person, place: step.place };
    case 'up':
      return { ...here, ground: false, place: null };
    case 'choose':
      return { ...here, person: step.person, place: step.place };
  }
}

/** The steps from `here` to where `target` resolves, made one at a time. */
function walk(here: Here, target: Spot): { steps: Step['kind'][]; end: Here } {
  const steps: Step['kind'][] = [];
  for (let step = nextStep(here, resolve(target, here, world)); step; step = nextStep(here, resolve(target, here, world))) {
    steps.push(step.kind);
    here = make(here, step);
    if (steps.length > 10) throw new Error('never settles');
  }
  return { steps, end: here };
}

describe('reading and writing the address', () => {
  it('still reads an address that calls the land the ground', () => {
    expect(readSpot(new URLSearchParams('v=ground&at=ely'))).toEqual(spot({ ground: true, at: 'ely' }));
  });

  it('reads the constellation, person, land and place', () => {
    const params = new URLSearchParams('c=thorne&p=jack&v=land&at=harwich');
    expect(readSpot(params)).toEqual({ c: 'thorne', p: 'jack', ground: true, at: 'harwich' });
  });

  it('ignores a place in the sky, and empty values', () => {
    expect(readSpot(new URLSearchParams('at=harwich&p=&c='))).toEqual(spot({}));
    expect(readSpot(new URLSearchParams('v=sky&at=harwich'))).toEqual(spot({}));
  });

  it('writes the spot over the address, keeping other parameters and the fragment', () => {
    const href = 'https://sky.example/?lang=en&p=old&at=harwich#t=abc';
    expect(writeSpot(href, spot({ c: 'marsh', p: 'ellen', ground: true, at: 'ely' }))).toBe(
      'https://sky.example/?lang=en&p=ellen&at=ely&c=marsh&v=land#t=abc',
    );
    expect(writeSpot(href, spot({ at: 'ely' }))).toBe('https://sky.example/?lang=en#t=abc');
  });

  it('reads back what it writes', () => {
    const written = spot({ c: 'thorne', p: 'jack', ground: true, at: 'harwich' });
    expect(readSpot(new URL(writeSpot('https://sky.example/', written)).searchParams)).toEqual(written);
  });
});

describe('recording the address', () => {
  const start = 'https://sky.example/';
  const one = 'https://sky.example/?c=marsh';
  const two = 'https://sky.example/?c=marsh&v=land';
  const three = 'https://sky.example/?c=marsh&v=land&at=ely';

  it('replaces the entry on arrival, then adds one per move', () => {
    const recorder = new Recorder();
    expect(recorder.record(one, start, false)).toBe('replace');
    expect(recorder.record(two, one, false)).toBe('push');
    expect(recorder.record(three, two, false)).toBe('push');
  });

  it('adds nothing while a move is under way, and one entry when it settles', () => {
    const recorder = new Recorder();
    recorder.record(one, one, false);
    expect(recorder.record(two, one, true)).toBeNull();
    expect(recorder.record(three, one, true)).toBeNull();
    expect(recorder.record(three, one, false)).toBe('push');
  });

  it('leaves the arrival to replace when the viewer opens mid-move', () => {
    const recorder = new Recorder();
    expect(recorder.record(two, start, true)).toBeNull();
    expect(recorder.record(three, start, false)).toBe('replace');
  });

  it('records nothing when the address already matches, and pushes the next move', () => {
    const recorder = new Recorder();
    expect(recorder.record(one, one, false)).toBeNull();
    expect(recorder.record(two, one, false)).toBe('push');
  });

  it('replaces the entry once after a restore', () => {
    const recorder = new Recorder();
    recorder.record(one, one, false);
    recorder.replaceNext();
    expect(recorder.record(two, three, false)).toBe('replace');
    expect(recorder.record(three, two, false)).toBe('push');
  });
});

describe('where an address can bring the viewer', () => {
  it('goes to the person’s constellation ahead of the one c names', () => {
    expect(resolve(spot({ c: 'marsh', p: 'jack' }), sky(0), world)).toEqual(sky(1, 'jack'));
  });

  it('drops a person the bundle does not have and goes to the constellation c names', () => {
    expect(resolve(spot({ c: 'thorne', p: 'nobody' }), sky(0, 'ellen'), world)).toEqual(sky(1));
  });

  it('stays in the constellation for an unknown or missing c', () => {
    expect(resolve(spot({ c: 'gone' }), sky(1, 'jack'), world)).toEqual(sky(1));
    expect(resolve(spot({}), land(0, 'ellen', 'ely'), world)).toEqual(sky(0));
  });

  it('drops a place that is not on the constellation’s land', () => {
    expect(resolve(spot({ c: 'marsh', ground: true, at: 'harwich' }), sky(0), world)).toEqual(land(0));
    expect(resolve(spot({ c: 'marsh', ground: true, at: 'nowhere' }), sky(0), world)).toEqual(land(0));
  });

  it('stays in the sky of a constellation with no land', () => {
    expect(resolve(spot({ c: 'fen', p: 'ada', ground: true, at: 'ely' }), land(0), world)).toEqual(sky(2, 'ada'));
  });
});

describe('stepping toward an address', () => {
  it('does nothing when the viewer is already there', () => {
    expect(nextStep(land(0, 'ellen', 'ely'), land(0, 'ellen', 'ely'))).toBeNull();
  });

  it('goes down straight to a place and person on the land', () => {
    expect(walk(sky(0), spot({ c: 'marsh', p: 'ellen', ground: true, at: 'ely' }))).toEqual({
      steps: ['down'],
      end: land(0, 'ellen', 'ely'),
    });
  });

  it('goes down, then chooses the person, for a land entry with a person and no place', () => {
    expect(walk(sky(0), spot({ c: 'marsh', p: 'ellen', ground: true }))).toEqual({ steps: ['down', 'choose'], end: land(0, 'ellen') });
  });

  it('walks back through places and people on the land, then up to the sky', () => {
    const entries = [
      spot({ c: 'marsh' }),
      spot({ c: 'marsh', ground: true, at: 'thornbury-farm' }),
      spot({ c: 'marsh', ground: true, at: 'ely' }),
      spot({ c: 'marsh', p: 'ellen', ground: true, at: 'ely' }),
    ];
    let here = land(0, 'ellen', 'ely');
    const taken: Step['kind'][][] = [];
    for (const entry of entries.slice(0, -1).reverse()) {
      const { steps, end } = walk(here, entry);
      taken.push(steps);
      here = end;
    }
    expect(taken).toEqual([['choose'], ['choose'], ['up']]);
    expect(here).toEqual(sky(0));
  });

  it('goes up without letting the person go when the sky entry still names them', () => {
    expect(walk(land(0, 'ellen', 'ely'), spot({ c: 'marsh', p: 'ellen' }))).toEqual({ steps: ['up'], end: sky(0, 'ellen') });
  });

  it('travels first, then goes down, for a place on another constellation’s land', () => {
    expect(walk(sky(0), spot({ c: 'thorne', p: 'jack', ground: true, at: 'harwich' }))).toEqual({
      steps: ['travel', 'down'],
      end: land(1, 'jack', 'harwich'),
    });
  });

  it('travels on the land, then chooses the place there', () => {
    expect(walk(land(0, 'ellen', 'ely'), spot({ c: 'thorne', ground: true, at: 'harwich' }))).toEqual({
      steps: ['travel', 'choose'],
      end: land(1, null, 'harwich'),
    });
  });

  it('travels, then goes up, for another constellation’s sky reached from the land', () => {
    expect(walk(land(0, null, 'ely'), spot({ c: 'thorne', p: 'jack' }))).toEqual({ steps: ['travel', 'up'], end: sky(1, 'jack') });
  });

  it('finishes in the sky for a constellation with no land', () => {
    expect(walk(land(0), spot({ c: 'fen', ground: true }))).toEqual({ steps: ['travel'], end: sky(2) });
  });

  it('finishes where it can for ids the bundle does not have', () => {
    expect(walk(sky(0, 'ellen'), spot({ c: 'gone', p: 'nobody', ground: true, at: 'nowhere' }))).toEqual({
      steps: ['down', 'choose'],
      end: land(0),
    });
  });

  it('heads for the latest of several addresses that arrive mid-flight, from where the flight lands', () => {
    const before = sky(0);
    const flight = nextStep(before, resolve(spot({ c: 'thorne' }), before, world))!;
    const landed = make(before, flight);
    const arrivedMidFlight = [spot({ c: 'marsh', p: 'ellen' }), spot({ c: 'thorne', p: 'jack', ground: true, at: 'harwich' })];
    expect(walk(landed, arrivedMidFlight.at(-1)!)).toEqual({ steps: ['down'], end: land(1, 'jack', 'harwich') });
  });

  it('settles within three steps from anywhere to anywhere', () => {
    const spots = [
      sky(0),
      sky(1, 'jack'),
      sky(2, 'ada'),
      land(0),
      land(0, 'ellen'),
      land(0, null, 'ely'),
      land(0, 'ellen', 'thornbury-farm'),
      land(1, 'jack', 'harwich'),
    ];
    const write = (h: Here): Spot => ({ c: world.constellations[h.system]!, p: h.person, ground: h.ground, at: h.place });
    for (const from of spots) {
      for (const to of spots) {
        const { steps, end } = walk(from, write(to));
        expect(end, `${JSON.stringify(from)} to ${JSON.stringify(to)}`).toEqual(to);
        expect(steps.length).toBeLessThanOrEqual(3);
      }
    }
  });
});
