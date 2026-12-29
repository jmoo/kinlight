<script lang="ts">
  import type { OldMap } from '../core/oldmaps.js';
  import { GROUND_WORDS } from '../core/words.js';

  let {
    on = $bindable(),
    strength = $bindable(),
    picked = $bindable(),
    choices,
    slim = false,
  }: {
    /** Whether the ground draws old maps. */
    on: boolean;
    /** How strongly they show, from `MIN_STRENGTH` to 1. */
    strength: number;
    /** The key of the map drawn over the others where they overlap. */
    picked: string | null;
    /** The maps drawn now that overlap one another, in drawing order; the last is on top. */
    choices: readonly OldMap[];
    /** Only the switch, where room is short. */
    slim?: boolean;
  } = $props();

  const id = $props.id();
  const MIN_STRENGTH = 0.2;
  let top = $derived(choices[choices.length - 1]?.key ?? '');
  const named = (map: OldMap) => (map.year === undefined ? map.title : `${map.title}, ${map.year}`);
</script>

<button type="button" class="switch" aria-pressed={on} onclick={() => (on = !on)}>
  {GROUND_WORDS.oldMaps} <b>{on ? 'on' : 'off'}</b>
</button>
{#if on && !slim}
  <label class="control" for="{id}-strength">
    <span>{GROUND_WORDS.strength}</span>
    <input
      id="{id}-strength"
      type="range"
      min={MIN_STRENGTH}
      max="1"
      step="0.05"
      bind:value={strength}
      aria-valuetext="{Math.round(strength * 100)}%"
    />
  </label>
  {#if choices.length > 1}
    <label class="control" for="{id}-top">
      <span>{GROUND_WORDS.onTop}</span>
      <select id="{id}-top" value={top} onchange={(e) => (picked = e.currentTarget.value)}>
        {#each [...choices].reverse() as map (map.key)}<option value={map.key}>{named(map)}</option>{/each}
      </select>
    </label>
  {/if}
{/if}

<style>
  .switch,
  .control {
    display: inline-flex;
    gap: 6px;
    align-items: center;
    font-family: var(--sans);
    font-size: 11px;
    letter-spacing: 0.07em;
    text-transform: uppercase;
    padding: 6px 10px;
    border: 1px solid var(--rule);
    border-radius: 6px;
    background: rgba(8, 10, 18, 0.6);
    color: var(--dim);
  }
  .switch b {
    color: var(--ink);
    font-weight: 500;
  }
  .switch:hover,
  .control:hover {
    border-color: rgba(236, 230, 214, 0.35);
  }
  .control {
    padding-top: 3px;
    padding-bottom: 3px;
    white-space: nowrap;
  }
  input[type='range'] {
    width: 76px;
    margin: 0;
    accent-color: var(--gold);
  }
  select {
    max-width: 136px;
    text-overflow: ellipsis;
    color: var(--ink);
    background: transparent;
    border: 0;
    text-transform: none;
    letter-spacing: 0;
    font-size: 12px;
  }
  select option {
    background: #0a0c16;
    color: var(--ink);
  }
</style>
