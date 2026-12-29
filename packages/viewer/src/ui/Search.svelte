<script lang="ts">
  import type { Bridge } from '../core/constellations.js';
  import { lifespan } from '../core/dates.js';
  import { kindOf } from '../core/places.js';
  import type { Family } from '../core/family.js';
  import { joinedTo, placeRoom, PlaceSearch, type Row, rowsOf, type Scoped, scope, type Search, withinOnMap } from '../core/search.js';
  import { KIND_WORDS, SEARCH_WORDS } from '../core/words.js';
  import Mark from './Mark.svelte';

  let {
    family,
    search,
    current,
    titles,
    systemOf,
    bridges,
    elsewhere,
    places,
    onpick,
    onplace,
  }: {
    family: Family;
    search: Search;
    /** The index of the constellation being visited. */
    current: number;
    /** Constellation titles, by index. */
    titles: readonly string[];
    systemOf: (id: string) => number;
    /** The links that cross between constellations. */
    bridges: readonly Bridge[];
    /** The constellation someone is in, when it is not the one being visited. */
    elsewhere: (id: string) => string;
    /** The places on the map of the constellation being visited. */
    places: ReadonlySet<string>;
    onpick: (id: string) => void;
    onplace: (id: string) => void;
  } = $props();

  const LIMIT = 8;

  let input: HTMLInputElement;
  let list: HTMLUListElement;
  let query = $state('');
  let open = $state(false);
  let active = $state(0);
  /** Constellations whose held-back matches the reader has asked to see. */
  let opened = $state<number[]>([]);
  let joined = $derived(joinedTo(current, bridges, systemOf));
  let scoped: Scoped = $derived(query.trim() ? scope(search.find(query, Infinity), current, systemOf, joined, LIMIT) : { hits: [], held: [] });
  let placeSearch = $derived(new PlaceSearch(places, family.data.places));
  let rows = $derived<Row[]>(rowsOf(scoped, placeSearch.find(query, placeRoom(scoped.hits.length, LIMIT)), opened));
  let words = $derived(places.size ? { ...SEARCH_WORDS, ...SEARCH_WORDS.withPlaces } : SEARCH_WORDS);

  $effect(() => {
    if (open) list?.children[active]?.scrollIntoView({ block: 'nearest' });
  });

  export function focus(): void {
    input.focus();
    input.select();
  }

  function choose(row: Row | undefined): void {
    if (!row) return;
    if (row.kind === 'more') {
      opened = [...opened, row.system];
      input.focus();
      return;
    }
    query = '';
    open = false;
    input.blur();
    if (row.kind === 'place') onplace(row.id);
    else onpick(row.id);
  }

  function onkeydown(e: KeyboardEvent): void {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!rows.length) return;
      open = true;
      active = (active + (e.key === 'ArrowDown' ? 1 : -1) + rows.length) % rows.length;
    } else if (e.key === 'Enter') {
      e.preventDefault();
      choose(rows[active]);
    } else if (e.key === 'Escape') {
      e.stopPropagation();
      if (query) query = '';
      else input.blur();
      open = false;
    }
  }

  const label = (id: string) => {
    const p = family.get(id)!;
    return { name: family.shortName(id), years: p.living ? 'with us now' : lifespan(p), away: elsewhere(id) };
  };

  const placeLabel = (id: string) => {
    const place = family.data.places[id]!;
    const within = withinOnMap(id, family.data.places, places);
    return { place, kind: kindOf(place) === 'other' ? '' : KIND_WORDS[kindOf(place)].one, within: within && family.data.places[within]!.name };
  };
</script>

<div class="search">
  <label class="visually-hidden" for="find">{words.label}</label>
  <input
    bind:this={input}
    bind:value={query}
    id="find"
    type="search"
    placeholder={words.placeholder}
    autocomplete="off"
    spellcheck="false"
    role="combobox"
    aria-expanded={open && query.trim() !== ''}
    aria-controls="find-results"
    aria-autocomplete="list"
    aria-activedescendant={open && rows.length ? `find-${active}` : undefined}
    oninput={() => {
      open = true;
      active = 0;
      opened = [];
    }}
    onfocus={() => (open = true)}
    onblur={() => setTimeout(() => (open = false), 150)}
    {onkeydown}
  />
  <ul bind:this={list} id="find-results" role="listbox" aria-label={words.results} class:on={open && query.trim() !== ''}>
    {#each rows as row, i (row.kind === 'more' ? `more-${row.system}` : `${row.kind}-${row.id}`)}
      <li
        id="find-{i}"
        role="option"
        aria-selected={i === active}
        class:on={i === active}
        class:more={row.kind === 'more'}
        onmousedown={(e) => {
          e.preventDefault();
          choose(row);
        }}
      >
        {#if row.kind === 'person'}
          {@const l = label(row.id)}
          <span>{l.name}{#if l.away}<em>{SEARCH_WORDS.in} {l.away}</em>{/if}</span><small>{l.years}</small>
        {:else if row.kind === 'place'}
          {@const l = placeLabel(row.id)}
          <span class="place"
            ><Mark kind={kindOf(l.place)} /><span>{l.place.name}{#if l.within}<em>{SEARCH_WORDS.in} {l.within}</em>{/if}</span></span
          ><small>{l.kind}</small>
        {:else}
          <span>{SEARCH_WORDS.more(row.count, titles[row.system]!)}</span>
        {/if}
      </li>
    {:else}
      <li class="none" role="option" aria-selected="false" aria-disabled="true">{words.none}</li>
    {/each}
  </ul>
</div>

<style>
  .search {
    position: relative;
  }
  input {
    width: 100%;
    font-size: 15px;
    color: var(--ink);
    background: rgba(8, 10, 18, 0.66);
    border: 1px solid var(--rule);
    border-radius: 8px;
    padding: 8px 11px;
    outline: none;
  }
  input::placeholder {
    color: var(--faint);
    font-style: italic;
  }
  input:focus-visible,
  input:focus {
    border-color: rgba(243, 201, 105, 0.6);
  }
  ul {
    position: absolute;
    left: 0;
    right: 0;
    top: calc(100% + 4px);
    margin: 0;
    padding: 4px;
    list-style: none;
    background: rgba(8, 10, 18, 0.97);
    border: 1px solid var(--rule);
    border-radius: 8px;
    display: none;
    z-index: 8;
    max-height: min(24rem, 55dvh);
    overflow-y: auto;
    overscroll-behavior: contain;
  }
  ul.on {
    display: block;
  }
  li {
    padding: 7px 8px;
    border-radius: 5px;
    cursor: pointer;
    font-size: 14.5px;
    display: flex;
    justify-content: space-between;
    gap: 8px;
    align-items: baseline;
  }
  li small {
    color: var(--faint);
    font-family: var(--sans);
    font-size: 11px;
    white-space: nowrap;
  }
  li.on,
  li:hover {
    background: rgba(243, 201, 105, 0.13);
    color: var(--gold);
  }
  li .place {
    display: flex;
    gap: 7px;
    align-items: baseline;
  }
  li em {
    display: block;
    font-family: var(--sans);
    font-style: normal;
    font-size: 10.5px;
    letter-spacing: 0.06em;
    color: var(--faint);
  }
  li.more {
    color: var(--faint);
    font-family: var(--sans);
    font-size: 12px;
  }
  li.none {
    color: var(--faint);
    font-style: italic;
    cursor: default;
    background: none;
  }
</style>
