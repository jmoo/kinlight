import { describe, expect, it } from 'vitest';
import { labelAt, type Probes, resolveHit } from '../src/sky/hit.js';
import type { Rect } from '../src/sky/labels.js';

/** Probes that find what they are given, and record which ran. */
function probes(found: { marked?: number; star?: number; label?: number; line?: number }) {
  const ran: string[] = [];
  const p: Probes = {
    marked: () => (ran.push('marked'), found.marked === undefined ? null : { bridge: found.marked }),
    star: () => (ran.push('star'), found.star ?? -1),
    label: () => (ran.push('label'), found.label ?? -1),
    line: () => (ran.push('line'), found.line === undefined ? null : { bridge: found.line }),
  };
  return { p, ran };
}

describe('what a pointer picks in the sky', () => {
  it('picks a star by its name when no star is near enough', () => {
    expect(resolveHit(probes({ label: 4 }).p)).toEqual({ star: 4 });
  });

  it('picks the star near the pointer over a name the pointer is also on', () => {
    const { p, ran } = probes({ star: 2, label: 4 });
    expect(resolveHit(p)).toEqual({ star: 2 });
    expect(ran).not.toContain('label');
  });

  it('picks a marker or cluster over a star and a name', () => {
    expect(resolveHit(probes({ marked: 1, star: 2, label: 4 }).p)).toEqual({ bridge: 1 });
  });

  it('picks a name over a link line', () => {
    expect(resolveHit(probes({ label: 4, line: 0 }).p)).toEqual({ star: 4 });
    expect(resolveHit(probes({ line: 0 }).p)).toEqual({ bridge: 0 });
  });

  it('picks nothing on empty sky', () => {
    expect(resolveHit(probes({}).p)).toBeNull();
  });
});

describe('finding the name under a point', () => {
  const names: [number, Rect][] = [
    [7, { x: 100, y: 100, w: 80, h: 16 }],
    [9, { x: 150, y: 110, w: 60, h: 16 }],
  ];

  it('finds the star whose name holds the point, edges included', () => {
    expect(labelAt(names, 101, 108)).toBe(7);
    expect(labelAt(names, 180, 116)).toBe(9);
    expect(labelAt(names, 100, 100)).toBe(7);
  });

  it('finds the name drawn last where two overlap', () => {
    expect(labelAt(names, 160, 113)).toBe(9);
  });

  it('finds nothing beside every name', () => {
    expect(labelAt(names, 99, 108)).toBe(-1);
    expect(labelAt(names, 140, 117)).toBe(-1);
    expect(labelAt([], 0, 0)).toBe(-1);
  });
});
