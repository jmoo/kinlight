import { describe, expect, it } from 'vitest';
import type { Box } from '../src/core/world.js';
import { Camera, frameMatches, frameSystem, MAX_FRAME_ZOOM } from '../src/sky/camera.js';
import type { Insets } from '../src/sky/types.js';

const W = 1400;
const H = 860;
const withRail: Insets = { left: 270, right: 0, top: 70, bottom: 115 };
const withPanel: Insets = { left: 0, right: 440, top: 70, bottom: 115 };

/** How much of the free sky the framed box spans, across and down. */
function spans(box: Box, insets: Insets) {
  const view = frameSystem(box, W, H, insets);
  const free = { w: W - insets.left - insets.right, h: H - insets.top - insets.bottom };
  return { view, across: ((box.maxX - box.minX) * view.k) / free.w, down: ((box.maxY - box.minY) * view.k) / free.h };
}

describe('framing a constellation', () => {
  /** A small constellation, taller for its width than the free sky. */
  const small: Box = { minX: 1000, minY: -500, maxX: 1600, maxY: -100 };
  /** A large constellation, much wider than tall. */
  const large: Box = { minX: -4000, minY: -2600, maxX: 4000, maxY: 0 };

  for (const [label, insets] of [
    ['beside the rail', withRail],
    ['beside an open panel', withPanel],
  ] as const) {
    it(`centres a small constellation and spans three quarters of the free sky’s height with it, ${label}`, () => {
      const { view, across, down } = spans(small, insets);
      expect([view.x, view.y]).toEqual([1300, -300]);
      expect(down).toBeCloseTo(0.75, 6);
      expect(across).toBeLessThan(0.85);
    });

    it(`fits a large wide constellation across the free sky with a margin, ${label}`, () => {
      const { across, down } = spans(large, insets);
      expect(across).toBeGreaterThan(0.75);
      expect(across).toBeLessThan(0.9);
      expect(down).toBeLessThan(0.75);
    });
  }

  it('never comes closer than the closest framing, for one or two people', () => {
    expect(frameSystem({ minX: 0, minY: 0, maxX: 0, maxY: 0 }, W, H, withRail).k).toBe(MAX_FRAME_ZOOM);
    expect(frameSystem({ minX: 0, minY: 0, maxX: 40, maxY: 0 }, W, H, withRail).k).toBe(MAX_FRAME_ZOOM);
  });

  it('still frames something when the insets leave almost no sky', () => {
    const { k } = frameSystem(small, 400, 300, { left: 270, right: 200, top: 140, bottom: 200 });
    expect(Number.isFinite(k) && k > 0).toBe(true);
  });
});

describe('changing the room the sky is framed in', () => {
  it('leaves every star where it stands on screen when a panel closes, now and where the camera is headed', () => {
    const camera = new Camera();
    camera.width = W;
    camera.height = H;
    camera.insets = withPanel;
    camera.current = { x: 120, y: -400, k: 0.8 };
    camera.target = { x: 300, y: -350, k: 1.2 };
    const star = { x: 40, y: -520 };
    const onScreen = () => [camera.toScreenX(star.x), camera.toScreenY(star.y)];
    const headed = () => {
      const c = camera.centre;
      return [(star.x - camera.target.x) * camera.target.k + c.x, (star.y - camera.target.y) * camera.target.k + c.y];
    };
    const [before, ahead] = [onScreen(), headed()];
    camera.holdInsets(withRail);
    expect(onScreen()[0]).toBeCloseTo(before[0]!, 9);
    expect(onScreen()[1]).toBeCloseTo(before[1]!, 9);
    expect(headed()[0]).toBeCloseTo(ahead[0]!, 9);
    expect(headed()[1]).toBeCloseTo(ahead[1]!, 9);
    expect(camera.current.k).toBe(0.8);
  });
});

describe('framing the people a filter matches', () => {
  // Stars 0–3 are in the constellation being visited; 4 is in another.
  const xy = Float64Array.from([0, 0, 1000, -600, 400, -200, -800, -100, 5000, 5000]);
  const members = [0, 1, 2, 3];
  const close = 1.2;

  it('frames the matching stars of this constellation inside the free sky', () => {
    const view = frameMatches(xy, members, new Set([1, 2]), W, H, withPanel, close)!;
    const free = { x0: withPanel.left, x1: W - withPanel.right, y0: withPanel.top, y1: H - withPanel.bottom };
    const cx = withPanel.left + (W - withPanel.left - withPanel.right) / 2;
    const cy = withPanel.top + (H - withPanel.top - withPanel.bottom) / 2;
    for (const i of [1, 2]) {
      const sx = (xy[2 * i]! - view.x) * view.k + cx;
      const sy = (xy[2 * i + 1]! - view.y) * view.k + cy;
      expect(sx).toBeGreaterThan(free.x0);
      expect(sx).toBeLessThan(free.x1);
      expect(sy).toBeGreaterThan(free.y0);
      expect(sy).toBeLessThan(free.y1);
    }
    expect([view.x, view.y]).toEqual([700, -400]);
  });

  it('comes no closer than the limit for a single match', () => {
    expect(frameMatches(xy, members, new Set([2]), W, H, withRail, close)).toEqual({ x: 400, y: -200, k: close });
  });

  it('ignores matches in other constellations, and frames nothing when only they match', () => {
    expect(frameMatches(xy, members, new Set([2, 4]), W, H, withRail, close)).toEqual({ x: 400, y: -200, k: close });
    expect(frameMatches(xy, members, new Set([4]), W, H, withRail, close)).toBeNull();
    expect(frameMatches(xy, members, new Set(), W, H, withRail, close)).toBeNull();
  });
});
