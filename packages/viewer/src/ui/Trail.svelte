<script lang="ts">
  import { type Ground, trailOf } from '../core/ground.js';
  import { placeName } from '../core/names.js';
  import { GROUND_WORDS } from '../core/words.js';
  import type { Box } from '../core/world.js';

  let {
    ground,
    place,
    onall,
    onbox,
    onplace,
  }: {
    ground: Ground;
    place: string;
    onall: () => void;
    onbox: (box: Box) => void;
    onplace: (id: string) => void;
  } = $props();

  let trail = $derived(trailOf(ground, place));
</script>

<nav class="trail" aria-label="Where on the map">
  <button type="button" onclick={onall}>{GROUND_WORDS.whole}</button>
  {#if trail.region}
    {@const region = trail.region}
    <span aria-hidden="true">▸</span><button type="button" onclick={() => onbox(region.box)}>{region.name}</button>
  {/if}
  {#each trail.places as id (id)}
    <span aria-hidden="true">▸</span><button type="button" aria-current={id === place ? 'location' : undefined} onclick={() => onplace(id)}
      >{placeName(ground.byId.get(id)!.place, 'map')}</button
    >
  {/each}
</nav>

<style>
  .trail {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 2px 7px;
    font-size: 14px;
    text-shadow: 0 0 10px #000;
  }
  button {
    padding: 0;
    border: 0;
    background: none;
    color: var(--dim);
    text-align: left;
  }
  button:hover {
    color: var(--ink);
    text-decoration: underline;
    text-underline-offset: 4px;
  }
  [aria-current] {
    color: var(--gold);
  }
  span {
    color: var(--faint);
    font-size: 10px;
  }
</style>
