<script lang="ts">
  import type { Snippet } from 'svelte';
  import type { Family } from '../core/family.js';
  import { GROUND_WORDS, VIEW_AS_WORDS } from '../core/words.js';
  import { lookerLists } from './people.js';

  type Names = 'auto' | 'all' | 'none';
  type Hue = 'light' | 'lineage';

  let {
    family,
    members,
    anchor,
    you,
    onyou,
    names = $bindable(),
    hue = $bindable(),
    onGround = false,
    looking = true,
    web = $bindable(false),
    hasStreets = false,
    streets = $bindable(true),
    children,
  }: {
    family: Family;
    /** Who is in the constellation being visited. */
    members: string[];
    /** Whose family the constellation is, when it has an anchor. */
    anchor: string | null;
    you: string | null;
    onyou: (id: string | null) => void;
    names: Names;
    hue: Hue;
    /** On the ground the sky's own options give way to the ground's. */
    onGround?: boolean;
    /** Whether to offer the choice of who is looking. */
    looking?: boolean;
    /** Whether the ground draws every path. */
    web?: boolean;
    /** Whether the ground has any place with streets around it. */
    hasStreets?: boolean;
    /** Whether the ground draws streets. */
    streets?: boolean;
    /** More of the ground's options, after its switches. */
    children?: Snippet;
  } = $props();

  const NAMES: Names[] = ['auto', 'all', 'none'];
  const HUES: Hue[] = ['light', 'lineage'];
  const HUE_WORDS: Record<Hue, string> = { light: 'story', lineage: 'lineage' };

  let people = $derived(lookerLists(family, members, you, anchor));
</script>

<div class="options">
  {#if looking}
    <label title={VIEW_AS_WORDS.title}>
      <span>{VIEW_AS_WORDS.label}</span>
      <select value={you ?? ''} onchange={(e) => onyou(e.currentTarget.value || null)}>
        <option value="">{VIEW_AS_WORDS.nobody}</option>
        {#if people.living.length}
          <optgroup label={VIEW_AS_WORDS.living}>
            {#each people.living as p (p.id)}<option value={p.id}>{p.label}</option>{/each}
          </optgroup>
        {/if}
        <optgroup label={people.living.length ? VIEW_AS_WORDS.others : VIEW_AS_WORDS.everyone}>
          {#each people.others as p (p.id)}<option value={p.id}>{p.label}</option>{/each}
        </optgroup>
      </select>
    </label>
  {/if}
  {#if onGround}
    <button type="button" aria-pressed={web} onclick={() => (web = !web)}>
      {GROUND_WORDS.web} <b>{web ? 'on' : 'off'}</b>
    </button>
    {#if hasStreets}
      <button type="button" aria-pressed={streets} onclick={() => (streets = !streets)}>
        {GROUND_WORDS.streets} <b>{streets ? 'on' : 'off'}</b>
      </button>
    {/if}
    {@render children?.()}
  {:else}
    <button type="button" onclick={() => (names = NAMES[(NAMES.indexOf(names) + 1) % NAMES.length]!)}>
      Names <b>{names}</b>
    </button>
    <button type="button" onclick={() => (hue = HUES[(HUES.indexOf(hue) + 1) % HUES.length]!)}>
      Color <b>{HUE_WORDS[hue]}</b>
    </button>
  {/if}
</div>

<style>
  .options {
    display: flex;
    gap: 8px;
    align-items: center;
    flex-wrap: wrap;
    font-family: var(--sans);
    font-size: 11px;
    letter-spacing: 0.07em;
    text-transform: uppercase;
    color: var(--dim);
  }
  button,
  label {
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
  button b {
    color: var(--ink);
    font-weight: 500;
  }
  select {
    color: var(--ink);
    background: transparent;
    border: 0;
    max-width: 160px;
    text-transform: none;
    letter-spacing: 0;
    font-size: 12px;
  }
  select option,
  select optgroup {
    background: #0a0c16;
    color: var(--ink);
  }
  button:hover,
  label:hover {
    border-color: rgba(236, 230, 214, 0.35);
  }
</style>
