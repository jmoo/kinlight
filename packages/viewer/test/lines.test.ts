import { describe, expect, it } from 'vitest';
import { linksBySystem, linksToDraw } from '../src/sky/lines.js';
import type { SkyScene, Star } from '../src/sky/types.js';

const star = (system: number): Star => ({ label: '', briefLabel: '', light: 1, living: false, placeholder: false, lineage: -1, system });

/**
 * Two systems. In system 0: 0 and 1 are 2's parents and married; 3 is alone;
 * 4 was raised by 1. In system 1: 5 is 6's parent.
 */
const scene: SkyScene = {
  stars: [0, 0, 0, 0, 0, 1, 1].map(star),
  parents: [
    { child: 2, parent: 0 },
    { child: 2, parent: 1, evidence: 'trees' },
    { child: 6, parent: 5 },
  ],
  ties: [{ a: 0, b: 1, kind: 'married' }],
  cares: [{ carer: 1, ward: 4, kind: 'foster' }],
  bridges: [],
  atlas: [],
  systems: [0, 1].map((s) => ({ title: `${s}`, offset: { x: 0, y: 0 }, scale: { minYear: 1800, maxYear: 1900, ref: 2000, stretch: 1 }, members: [], bounds: { minX: 0, minY: 0, maxX: 0, maxY: 0 } })),
};
const bySystem = linksBySystem(scene);

describe('which family links are drawn', () => {
  it('with nobody chosen: every link of the system being visited, faintly, and no other', () => {
    expect(linksToDraw(scene, bySystem, { system: 0, related: null }, -1)).toEqual({
      web: { parents: [0, 1], ties: [0], cares: [0] },
      kin: null,
    });
    expect(linksToDraw(scene, bySystem, { system: 1, related: null }, -1).web).toEqual({ parents: [2], ties: [], cares: [] });
  });

  it('with someone chosen: the faint web still, and their kin’s links brightly', () => {
    const drawn = linksToDraw(scene, bySystem, { system: 0, related: new Set([1, 2, 4]) }, 4);
    expect(drawn.web).toEqual({ parents: [0, 1], ties: [0], cares: [0] });
    expect(drawn.kin).toEqual({ parents: [1], ties: [], cares: [0] });
  });
});
