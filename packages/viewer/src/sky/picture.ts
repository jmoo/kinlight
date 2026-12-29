import { Camera, boxAround } from './camera.js';
import { Canvas2DRenderer, horizonHeight } from './canvas2d.js';
import type { Backdrop, SkyScene } from './types.js';

/** The window a picture is drawn as if seen in, in CSS pixels: it fixes how large stars and lines are beside the frame. */
const WINDOW = 1600;

/**
 * One system alone in a still sky over its skyline, with no words, `aspect` times as wide as
 * it is high and at least `pixels` pixels wide.
 */
export function skyPicture(scene: SkyScene, positions: Float64Array, system: number, backdrop: Backdrop, aspect: number, pixels: number): HTMLCanvasElement {
  const width = WINDOW;
  const height = WINDOW / aspect;
  const canvas = document.createElement('canvas');
  const renderer = new Canvas2DRenderer(canvas, { plain: true });
  renderer.resize(width, height, Math.max(2, pixels / WINDOW));
  renderer.setScene(scene);

  const camera = new Camera();
  camera.width = width;
  camera.height = height;
  camera.insets = { left: 0, right: 0, top: 0, bottom: horizonHeight(height) };
  const box = boxAround(positions, scene.systems[system]!.members);
  if (box) camera.frame(box, true);

  const screen = new Float64Array(positions.length);
  for (let i = 0; i < positions.length; i += 2) {
    screen[i] = camera.toScreenX(positions[i]!);
    screen[i + 1] = camera.toScreenY(positions[i + 1]!);
  }
  renderer.draw(
    { width, height, time: 0, motion: false, camera, positions, screen, insets: camera.insets, overview: false, travel: null, covered: () => [] },
    { mode: 'dome', system, selected: -1, hovered: -1, related: null, path: null, highlight: null, names: 'none', hue: 'light', backdrop },
  );
  renderer.destroy();
  return canvas;
}
