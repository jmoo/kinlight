<script lang="ts">
  import { placeName } from '../core/names.js';
  import type { Ground } from '../core/ground.js';
  import { kindOf } from '../core/places.js';
  import type { Box } from '../core/world.js';
  import { GROUND_WORDS } from '../core/words.js';
  import type { Family } from '../core/family.js';
  import Mark from './Mark.svelte';
  import Told from './Told.svelte';

  let {
    ground,
    family,
    onbox,
    onplace,
    onpick,
  }: {
    ground: Ground;
    family: Family;
    onbox: (box: Box) => void;
    onplace: (id: string) => void;
    onpick: (person: string) => void;
  } = $props();

  /** A list of places with each one's places inside it after it, indented. */
  const nested = (ids: readonly string[]) => {
    const here = new Set(ids);
    const out: { id: string; depth: number }[] = [];
    const visit = (id: string, depth: number) => {
      out.push({ id, depth });
      for (const child of ground.byId.get(id)!.children) if (here.has(child)) visit(child, depth + 1);
    };
    for (const id of ids) {
      const parent = ground.byId.get(id)!.parent;
      if (!parent || !here.has(parent)) visit(id, 0);
    }
    return out;
  };

  let groups = $derived([
    ...ground.regions.map((r) => ({ name: r.name, box: r.box as Box | null, places: nested(r.places) })),
    ...(ground.loose.length ? [{ name: GROUND_WORDS.elsewhere, box: null, places: nested(ground.loose) }] : []),
  ]);
</script>

<section class="places" aria-label={GROUND_WORDS.places}>
  {#each groups as group, i (i)}
    <h2>
      {#if group.box}
        {@const box = group.box}
        <button type="button" onclick={() => onbox(box)}>{group.name}</button>
      {:else}{group.name}{/if}
    </h2>
    <ul>
      {#each group.places as p (p.id)}
        {@const place = ground.byId.get(p.id)!.place}
        <li style:padding-left="{p.depth * 14}px">
          <button type="button" onclick={() => onplace(p.id)}><Mark kind={kindOf(place)} />{p.depth ? placeName(place, 'map') : place.name}<Told {place} /></button>
        </li>
      {/each}
    </ul>
  {/each}
  {#if ground.unlocated.length}
    <h2>{GROUND_WORDS.byNameHeading}</h2>
    <ul>
      {#each ground.unlocated as u (u.id)}
        <li class="unlocated">
          {u.place.name}
          <span>
            {#each u.people as v, i (i)}{#if i}, {/if}<button type="button" onclick={() => onpick(v.id)}>{family.shortName(v.id)}</button>{/each}
          </span>
        </li>
      {/each}
    </ul>
  {/if}
</section>

<style>
  h2 {
    font-family: var(--sans);
    font-weight: 400;
    font-size: 10px;
    letter-spacing: 0.18em;
    text-transform: uppercase;
    color: var(--faint);
    margin: 12px 0 4px;
  }
  h2:first-child {
    margin-top: 0;
  }
  h2 button {
    padding: 0;
    border: 0;
    background: none;
    color: inherit;
    letter-spacing: inherit;
    text-transform: inherit;
  }
  h2 button:hover {
    color: var(--gold);
  }
  ul {
    list-style: none;
    margin: 0;
    padding: 0;
    font-size: 14px;
  }
  li button {
    display: inline-flex;
    align-items: baseline;
    gap: 7px;
    padding: 3px 0;
    border: 0;
    background: none;
    color: var(--dim);
    text-align: left;
    line-height: 1.3;
  }
  li button:hover {
    color: var(--ink);
  }
  li button :global(.mark) {
    color: var(--gold);
    opacity: 0.8;
    align-self: center;
  }
  .unlocated {
    color: var(--dim);
    padding: 3px 0;
  }
  .unlocated span {
    display: block;
    font-size: 12px;
    color: var(--faint);
  }
  .unlocated span button {
    padding: 0;
    font-size: 12px;
    color: var(--faint);
    text-decoration: underline dotted;
  }
</style>
