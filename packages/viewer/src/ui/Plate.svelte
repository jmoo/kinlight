<script lang="ts">
  import { drawPlate } from '../sky/scenes.js';
  import type { Backdrop } from '../sky/types.js';

  let {
    backdrop,
    image,
    credit,
    caption,
    seed,
  }: { backdrop: Backdrop; image: string | null; credit: string | undefined; caption: string; seed: string } = $props();

  let canvas: HTMLCanvasElement | undefined = $state();

  $effect(() => {
    if (canvas && !image) drawPlate(canvas, backdrop, seed);
  });
</script>

<figure class="plate">
  {#if image}
    <img src={image} alt="" />
  {:else}
    <canvas bind:this={canvas} width="880" height="340" aria-hidden="true"></canvas>
  {/if}
  {#if caption || (image && credit)}
    <figcaption class:drawn={!image}>
      <span>{caption}</span>
      {#if image && credit}<small>{credit}</small>{/if}
    </figcaption>
  {/if}
</figure>

<style>
  .plate {
    position: relative;
    margin: 0;
    height: 170px;
    overflow: hidden;
    border-bottom: 1px solid var(--rule);
    background: #b79f72;
  }
  canvas,
  img {
    width: 100%;
    height: 100%;
    display: block;
    object-fit: cover;
  }
  img {
    filter: sepia(0.35) contrast(1.05);
  }
  figcaption {
    position: absolute;
    left: 0;
    right: 0;
    bottom: 0;
    padding: 18px 56px 8px 16px;
    background: linear-gradient(transparent, rgba(4, 5, 11, 0.8));
    display: flex;
    justify-content: space-between;
    gap: 10px;
    font-family: var(--sans);
    font-size: 10.5px;
    letter-spacing: 0.14em;
    text-transform: uppercase;
    color: var(--ink);
  }
  /* Dark enough behind the words where the pale sky shows between the roofs. */
  .drawn {
    background: linear-gradient(transparent, rgba(4, 5, 11, 0.66) 45%, rgba(4, 5, 11, 0.85));
  }
  @media (max-width: 719px) {
    .plate {
      height: 112px;
    }
  }
  small {
    letter-spacing: 0.04em;
    text-transform: none;
    color: var(--dim);
  }
</style>
