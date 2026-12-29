<script lang="ts">
  import type { PlaceKind } from '@kinlight/schema';
  import { KIND_ORDER } from '../core/kinds.js';
  import { GROUND_WORDS, KIND_WORDS } from '../core/words.js';
  import Mark from './Mark.svelte';

  let {
    kinds,
    hidden = $bindable(),
    inline = false,
  }: {
    /** The kinds of place on the ground, with how many places of each. */
    kinds: readonly { kind: PlaceKind; count: number }[];
    /** The kinds turned off. */
    hidden: ReadonlySet<PlaceKind>;
    /** The list always open, under a heading, rather than behind a switch. */
    inline?: boolean;
  } = $props();

  const id = $props.id();
  let open = $state(false);
  let root: HTMLDivElement | undefined = $state();
  let opener: HTMLButtonElement | undefined = $state();
  let shown = $derived(kinds.filter((k) => !hidden.has(k.kind)).length);

  function toggle(kind: PlaceKind): void {
    const next = new Set(hidden);
    if (!next.delete(kind)) next.add(kind);
    hidden = next;
  }

  function only(kind: PlaceKind): void {
    hidden = new Set(KIND_ORDER.filter((k) => k !== kind));
  }

  function close(): void {
    open = false;
    opener?.focus();
  }

  function onkeydown(e: KeyboardEvent): void {
    if (e.key !== 'Escape' || !open) return;
    e.preventDefault();
    close();
  }

  function onpointerdown(e: PointerEvent): void {
    if (open && !root?.contains(e.target as Node)) open = false;
  }
</script>

<svelte:window {onpointerdown} />

{#snippet list()}
  <button type="button" class="all" disabled={shown === kinds.length} onclick={() => (hidden = new Set())}>{GROUND_WORDS.allKinds}</button>
  <ul>
    {#each kinds as { kind, count } (kind)}
      <li>
        <button type="button" class="kind" aria-pressed={!hidden.has(kind)} onclick={() => toggle(kind)}>
          <Mark {kind} />
          <span class="name">{KIND_WORDS[kind].many}</span>
          <span class="count">{count}</span>
        </button>
        <button type="button" class="only" aria-label={GROUND_WORDS.onlyLabel(kind)} title={GROUND_WORDS.onlyLabel(kind)} onclick={() => only(kind)}>{GROUND_WORDS.only}</button>
      </li>
    {/each}
  </ul>
{/snippet}

{#if inline}
  <div class="kinds inline" role="group" aria-labelledby="{id}-label">
    <p class="label" id="{id}-label">{GROUND_WORDS.kindsLabel}</p>
    {@render list()}
  </div>
{:else}
  <div class="kinds" bind:this={root} {onkeydown} role="presentation">
    <button type="button" class="switch" bind:this={opener} aria-expanded={open} aria-controls={id} aria-label="{GROUND_WORDS.kindsLabel}: {GROUND_WORDS.kindsShown(shown, kinds.length)}" onclick={() => (open = !open)}>
      {GROUND_WORDS.kinds} <b>{GROUND_WORDS.kindsShown(shown, kinds.length)}</b>
    </button>
    {#if open}
      <div class="menu" {id} role="group" aria-label={GROUND_WORDS.kindsLabel}>
        {@render list()}
      </div>
    {/if}
  </div>
{/if}

<style>
  .kinds {
    position: relative;
    font-family: var(--sans);
    font-size: 11px;
    letter-spacing: 0.07em;
    color: var(--dim);
  }
  .kinds.inline {
    flex: 1 0 100%;
  }
  .switch {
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
  .switch[aria-expanded='true'] {
    border-color: rgba(236, 230, 214, 0.35);
  }
  .menu {
    position: absolute;
    top: calc(100% + 6px);
    right: 0;
    width: 220px;
    max-height: calc(100vh - 120px);
    overflow-y: auto;
    padding: 8px;
    border: 1px solid var(--rule);
    border-radius: 8px;
    background: rgba(8, 10, 18, 0.94);
    backdrop-filter: blur(8px);
    -webkit-backdrop-filter: blur(8px);
    z-index: 5;
  }
  .label {
    margin: 0 0 6px;
    text-transform: uppercase;
  }
  ul {
    list-style: none;
    margin: 0;
    padding: 0;
  }
  li {
    display: flex;
    align-items: stretch;
    gap: 2px;
  }
  button {
    font-family: var(--sans);
    border: 0;
    background: none;
    color: inherit;
    cursor: pointer;
  }
  .kind {
    flex: 1;
    display: flex;
    align-items: center;
    gap: 9px;
    padding: 6px 6px;
    border-radius: 5px;
    font-size: 13px;
    letter-spacing: 0;
    text-align: left;
    color: var(--faint);
  }
  .kind[aria-pressed='true'] {
    color: var(--ink);
  }
  .kind[aria-pressed='true'] :global(.mark) {
    color: var(--gold);
  }
  .kind[aria-pressed='false'] .name {
    text-decoration: line-through;
    text-decoration-color: rgba(236, 230, 214, 0.3);
  }
  .name {
    flex: 1;
  }
  .count {
    font-size: 11px;
    color: var(--faint);
    font-variant-numeric: tabular-nums;
  }
  .only {
    padding: 0 8px;
    border-radius: 5px;
    font-size: 10px;
    letter-spacing: 0.1em;
    text-transform: uppercase;
    color: var(--faint);
  }
  .kind:hover,
  .only:hover,
  .all:hover:enabled {
    background: rgba(255, 255, 255, 0.06);
    color: var(--ink);
  }
  .all {
    display: block;
    width: 100%;
    margin-bottom: 4px;
    padding: 6px;
    border-radius: 5px;
    font-size: 10.5px;
    letter-spacing: 0.1em;
    text-transform: uppercase;
    text-align: left;
    color: var(--gold);
  }
  .all:disabled {
    color: var(--faint);
    cursor: default;
  }
</style>
