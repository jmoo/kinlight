<script lang="ts">
  import { formatDate } from '../core/dates.js';
  import type { Ground } from '../core/ground.js';
  import { placeName } from '../core/names.js';
  import { mapsOfPlace } from '../core/oldmaps.js';
  import { kindOf, opening } from '../core/places.js';
  import { GROUND_WORDS, KIND_WORDS } from '../core/words.js';
  import { plateOf } from '../core/plate.js';
  import { backdropFor } from '../sky/scenes.js';
  import type { Model } from './model.js';
  import Mark from './Mark.svelte';
  import Papers from './Papers.svelte';
  import Paragraphs from './Paragraphs.svelte';
  import Plate from './Plate.svelte';
  import Sheet from './Sheet.svelte';
  import Sources from './Sources.svelte';
  import Told from './Told.svelte';

  let {
    model,
    ground,
    id,
    onpick,
    onplace,
    onfly,
    onmap,
    onclose,
  }: {
    model: Model;
    ground: Ground;
    id: string;
    /** Chooses someone: their path shows and their story opens in this panel's place. */
    onpick: (person: string) => void;
    /** Chooses another place and flies to it. */
    onplace: (place: string) => void;
    onfly: () => void;
    /** Shows an old map of the place, by its key, and flies to it. */
    onmap: (key: string) => void;
    onclose: () => void;
  } = $props();

  let heading: HTMLHeadingElement | undefined = $state();

  export function focusHeading(): void {
    heading?.focus();
  }

  let gp = $derived(ground.byId.get(id)!);
  let place = $derived(gp.place);
  let plate = $derived(plateOf(place));
  let parent = $derived(gp.parent ? ground.byId.get(gp.parent)! : null);
  /** The kind in words, or nothing for a place of no particular kind. */
  let kind = $derived(kindOf(place) === 'other' ? '' : KIND_WORDS[kindOf(place)].one);
  let home = $derived(gp.people.filter((v) => v.home));
  let among = $derived(gp.people.filter((v) => !v.home));
  let pieces = $derived(gp.areas.filter((a) => a.approximate));
  let maps = $derived(mapsOfPlace(gp));
  let story = $derived(place.story ?? []);
  let folded = $derived(opening(story));
  let unfolded = $state(false);
  let shownStory = $derived(unfolded ? story : story.slice(0, folded));
  const name = (person: string) => model.family.briefName(person);
  const born = (person: string) => {
    const date = model.family.get(person)?.born;
    return date ? formatDate(date) : '';
  };
</script>

<Sheet labelledby="place-name" {onclose}>
  <Plate
    backdrop={backdropFor(kindOf(place))}
    image={model.url(plate?.image)}
    credit={plate?.credit}
    caption={place.region ?? ''}
    seed={id}
  />
  <div class="body">
    {#if kind || parent}
      <p class="kicker">
        {kind}{kind && parent ? ' · ' : ''}{#if parent}{GROUND_WORDS.within} <button type="button" class="link" onclick={() => onplace(parent.id)}>{parent.place.name}</button>{/if}
      </p>
    {/if}
    <h2 id="place-name" tabindex="-1" bind:this={heading}>{place.name}</h2>
    {#if place.tagline}<p class="tagline">{place.tagline}</p>{/if}
    {#each pieces as piece, i (i)}
      <p class="note">{GROUND_WORDS.piece(piece.name)}</p>
    {/each}
    <button type="button" class="fly" onclick={onfly}>{GROUND_WORDS.fly}</button>

    {#if story.length}
      <div class="story" id="place-story"><Paragraphs paragraphs={shownStory} /></div>
      {#if folded < story.length}
        <button type="button" class="more" aria-expanded={unfolded} aria-controls="place-story" onclick={() => (unfolded = !unfolded)}
          >{unfolded ? GROUND_WORDS.readLess : GROUND_WORDS.readOn}</button
        >
      {/if}
    {/if}

    {#if maps.length}
      <h3>{GROUND_WORDS.mapsHere}</h3>
      <div class="chips">
        {#each maps as map (map.key)}
          <button type="button" onclick={() => onmap(map.key)}>{map.title}{#if map.year !== undefined}<small class="year">{map.year}</small>{/if}</button>
        {/each}
      </div>
    {/if}

    {#if gp.children.length}
      <h3>{GROUND_WORDS.inside}</h3>
      <div class="chips">
        {#each gp.children as child (child)}
          {@const inside = ground.byId.get(child)!.place}
          <button type="button" class="inside" onclick={() => onplace(child)}><Mark kind={kindOf(inside)} />{placeName(inside, 'map')}<Told place={inside} /></button>
        {/each}
      </div>
    {/if}

    {#if gp.people.length}
      <h3>{GROUND_WORDS.lives(gp.people.length)}</h3>
      {#each [{ label: GROUND_WORDS.home, list: home }, { label: GROUND_WORDS.among, list: among }] as group (group.label)}
        {#if group.list.length}
          <p class="group">{group.label}</p>
          <div class="chips">
            {#each group.list as v (v.id)}
              <button type="button" class:noted={v.note !== undefined} onclick={() => onpick(v.id)}
                >{name(v.id)}{#if born(v.id)}<small class="year">{born(v.id)}</small>{/if}{#if v.note}<span class="said">{v.note}</span>{/if}</button
              >
            {/each}
          </div>
        {/if}
      {/each}
    {/if}

    {#if gp.livesInside.length}
      <h3>{GROUND_WORDS.livesInside}</h3>
      <div class="chips">
        {#each gp.livesInside as person (person)}
          <button type="button" onclick={() => onpick(person)}
            >{name(person)}{#if born(person)}<small class="year">{born(person)}</small>{/if}</button
          >
        {/each}
      </div>
    {/if}

    <Papers {model} media={place.media ?? []} />
    <Sources sources={place.sources ?? []} />
  </div>
</Sheet>

<style>
  .link {
    padding: 0;
    border: 0;
    background: none;
    color: var(--gold);
    text-decoration: underline dotted;
    text-underline-offset: 3px;
  }
  .kicker .link {
    letter-spacing: inherit;
    text-transform: inherit;
  }
  .tagline {
    margin: 10px 0 0;
    font-size: 17px;
    line-height: 1.45;
  }
  .more {
    margin: -4px 0 0;
    padding: 0;
    border: 0;
    background: none;
    font-family: var(--sans);
    font-size: 12px;
    color: var(--gold);
    text-decoration: underline dotted;
    text-underline-offset: 3px;
  }
  .note {
    margin: 6px 0 0;
    font-size: 14px;
    font-style: italic;
    color: var(--dim);
  }
  .fly {
    margin-top: 14px;
    font-family: var(--sans);
    font-size: 11px;
    letter-spacing: 0.1em;
    text-transform: uppercase;
    color: var(--gold);
    background: rgba(243, 201, 105, 0.08);
    border: 1px solid rgba(243, 201, 105, 0.45);
    border-radius: 999px;
    padding: 7px 14px;
  }
  .fly:hover {
    background: rgba(243, 201, 105, 0.16);
  }
  .group {
    margin: 14px 0 8px;
    font-family: var(--sans);
    font-size: 11px;
    color: var(--dim);
  }
  .year {
    margin: 0 0 0 6px;
  }
  .inside {
    display: inline-flex;
    align-items: center;
    gap: 7px;
  }
  .inside :global(.mark) {
    color: var(--gold);
  }
</style>
