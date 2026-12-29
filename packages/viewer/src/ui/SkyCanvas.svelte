<script lang="ts">
  import { onMount } from 'svelte';
  import type { Mode } from '../core/layout.js';
  import { Canvas2DRenderer } from '../sky/canvas2d.js';
  import { Sky } from '../sky/sky.js';
  import type { SkyScene } from '../sky/types.js';

  let {
    scene,
    positions,
    lift = 0,
    onselect,
    onhover,
    onbridge,
    onsystem,
    onready,
  }: {
    scene: SkyScene;
    positions: Record<Mode, Float64Array>;
    /** How far the sky has risen out of view toward the ground, from 0 to 1. */
    lift?: number;
    onselect: (index: number) => void;
    onhover: (index: number, x: number, y: number) => void;
    onbridge: (index: number) => void;
    onsystem: (index: number) => void;
    onready: (sky: Sky) => void;
  } = $props();

  let canvas: HTMLCanvasElement;

  onMount(() => {
    const sky = new Sky(canvas, new Canvas2DRenderer(canvas), {
      select: (i) => onselect(i),
      hover: (i, x, y) => onhover(i, x, y),
      bridge: (i) => onbridge(i),
      system: (i) => onsystem(i),
    });
    sky.setScene(scene, positions);
    onready(sky);
    return () => sky.destroy();
  });
</script>

<canvas
  bind:this={canvas}
  class="sky"
  aria-hidden="true"
  style:transform={lift ? `translateY(${-42 * lift}%)` : null}
  style:opacity={lift ? 1 - lift : null}
  style:visibility={lift >= 1 ? 'hidden' : null}
></canvas>

<style>
  .sky {
    position: fixed;
    inset: 0;
    width: 100%;
    height: 100%;
    display: block;
    cursor: grab;
    touch-action: none;
  }
  .sky:global(.drag) {
    cursor: grabbing;
  }
  .sky:global(.hit) {
    cursor: pointer;
  }
</style>
