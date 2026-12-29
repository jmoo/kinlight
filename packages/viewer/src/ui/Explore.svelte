<script lang="ts">
  import { yearOf } from '../core/dates.js';
  import type { Family } from '../core/family.js';
  import type { Filter, FilterGroup } from '../core/filters.js';
  import type { Layout } from '../core/layout.js';

  let {
    family,
    layout,
    groups,
    start,
    active,
    onfilter,
    onpick,
  }: {
    family: Family;
    layout: Layout;
    groups: FilterGroup[];
    start: string[];
    active: Filter | null;
    onfilter: (key: string | null) => void;
    onpick: (id: string) => void;
  } = $props();

  const CAP = 12;

  let list = $derived.by(() => {
    if (!active) return start;
    const weight = (id: string) => {
      const p = family.get(id)!;
      return p.living ? -1 : p.light;
    };
    const year = (id: string) => layout.year[layout.index.get(id)!]!;
    return [...active.ids].sort((a, b) => weight(b) - weight(a) || year(a) - year(b) || (a < b ? -1 : 1));
  });

  const shortYear = (id: string) => {
    const p = family.get(id)!;
    if (p.living) return '';
    return p.born ? `${p.born.qualifier === 'about' || p.born.to ? 'c. ' : ''}${yearOf(p.born)}` : '';
  };
</script>

{#if groups.length}
  <div class="filters" role="group" aria-label="Threads to follow">
    {#each groups as group, i (i)}
      <div class="group">
        <div class="label">{group.label}</div>
        <div class="chips">
          {#each group.filters as filter (filter.key)}
            <button
              type="button"
              class="chip"
              aria-pressed={active?.key === filter.key}
              onclick={() => onfilter(active?.key === filter.key ? null : filter.key)}>{filter.label}</button
            >
          {/each}
        </div>
      </div>
    {/each}
  </div>
{/if}

{#if list.length}
  <section class="start" aria-label={active ? active.label : 'Stories to start with'}>
    <h2>
      {#if active}<b>{active.label}</b> · {list.length} {list.length === 1 ? 'person' : 'people'}{:else}Stories to start with{/if}
    </h2>
    <ul>
      {#each list.slice(0, CAP) as id, i (i)}
        <li>
          <button type="button" onclick={() => onpick(id)}>
            <i aria-hidden="true">✦</i><span>{family.shortName(id)} <em>{shortYear(id)}</em></span>
          </button>
        </li>
      {/each}
      {#if list.length > CAP}
        <li class="more">and {list.length - CAP} more, lit in the sky</li>
      {/if}
    </ul>
  </section>
{/if}

<style>
  .group {
    margin-bottom: 9px;
  }
  .label,
  h2 {
    font-family: var(--sans);
    font-weight: 400;
    font-size: 10px;
    letter-spacing: 0.18em;
    text-transform: uppercase;
    color: var(--faint);
    margin: 0 0 5px;
  }
  h2 b {
    color: var(--gold);
    font-weight: 500;
  }
  .chips {
    display: flex;
    flex-wrap: wrap;
    gap: 5px;
  }
  .chip {
    font-family: var(--sans);
    font-size: 11.5px;
    color: var(--dim);
    background: rgba(8, 10, 18, 0.6);
    border: 1px solid var(--rule);
    border-radius: 999px;
    padding: 4px 10px;
  }
  .chip:hover {
    color: var(--ink);
    border-color: rgba(236, 230, 214, 0.35);
  }
  .chip[aria-pressed='true'] {
    color: #1a1408;
    background: var(--gold);
    border-color: var(--gold);
  }
  .start {
    margin-top: 6px;
  }
  ul {
    list-style: none;
    margin: 0;
    padding: 0;
    font-size: 14px;
  }
  li button {
    display: flex;
    gap: 8px;
    align-items: baseline;
    width: 100%;
    padding: 4px 0;
    border: 0;
    background: none;
    color: var(--dim);
    text-align: left;
    line-height: 1.3;
  }
  li button:hover {
    color: var(--ink);
  }
  i {
    font-style: normal;
    color: var(--gold);
    font-size: 9px;
  }
  em {
    color: var(--faint);
    font-size: 12px;
  }
  .more {
    color: var(--faint);
    font-style: italic;
    padding: 4px 0;
  }
</style>
