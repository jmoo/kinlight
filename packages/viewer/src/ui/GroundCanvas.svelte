<script lang="ts">
  import { onMount } from 'svelte';
  import type { OldMap } from '../core/oldmaps.js';
  import { GROUND_WORDS } from '../core/words.js';
  import { loadLand } from '../ground/land.js';
  import { GroundView } from '../ground/view.js';

  let {
    visible,
    onready,
    onchoose,
    onvisit,
    onlift,
    oncredits,
    onoldmaps,
    onpickmap,
  }: {
    /** Drawn and taking input; otherwise hidden and paused. */
    visible: boolean;
    onready: (view: GroundView) => void;
    onchoose: (place: string | null) => void;
    onvisit: (place: string) => void;
    onlift: (amount: number) => void;
    oncredits: (credits: readonly string[]) => void;
    onoldmaps: (drawn: readonly OldMap[], choices: readonly OldMap[]) => void;
    onpickmap: (key: string) => void;
  } = $props();

  let canvas: HTMLCanvasElement;
  let failed = $state(false);

  onMount(() => {
    const view = new GroundView(canvas, { choose: (id) => onchoose(id), visit: (id) => onvisit(id), lift: (amount) => onlift(amount), credits: (list) => oncredits(list),
      oldMaps: (drawn, choices) => onoldmaps(drawn, choices),
      pickMap: (key) => onpickmap(key),
    });
    let live = true;
    loadLand().then(
      (land) => {
        if (live) view.setLand(land);
      },
      () => (failed = true),
    );
    onready(view);
    return () => {
      live = false;
      view.destroy();
    };
  });
</script>

<canvas bind:this={canvas} class="ground" class:visible aria-hidden="true"></canvas>
{#if failed && visible}<p class="failed">{GROUND_WORDS.noCoast}</p>{/if}

<style>
  .ground {
    position: fixed;
    inset: 0;
    width: 100%;
    height: 100%;
    display: block;
    cursor: grab;
    touch-action: none;
    visibility: hidden;
    pointer-events: none;
    z-index: 1;
  }
  .ground.visible {
    visibility: visible;
    pointer-events: auto;
  }
  .ground:global(.drag) {
    cursor: grabbing;
  }
  .ground:global(.hit) {
    cursor: pointer;
  }
  .failed {
    position: fixed;
    left: 50%;
    bottom: calc(40px + var(--safe-bottom));
    transform: translateX(-50%);
    margin: 0;
    font-family: var(--sans);
    font-size: 12px;
    color: var(--dim);
    pointer-events: none;
    z-index: 2;
  }
</style>
