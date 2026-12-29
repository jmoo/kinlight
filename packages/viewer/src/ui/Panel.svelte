<script lang="ts">
  import { type BundlePerson, safeHref } from '@kinlight/schema';
  import { lifespan } from '../core/dates.js';
  import { kindOf, locatable, lookup, noteOf, placesOf } from '../core/places.js';
  import { EVIDENCE_WORDS, GROUND_WORDS, lightWords } from '../core/words.js';
  import { plateOf } from '../core/plate.js';
  import { backdropFor } from '../sky/scenes.js';
  import type { Model } from './model.js';
  import Papers from './Papers.svelte';
  import Paragraphs from './Paragraphs.svelte';
  import { kinChips, relationLine } from './people.js';
  import Plate from './Plate.svelte';
  import Sheet from './Sheet.svelte';
  import Sources from './Sources.svelte';

  let {
    model,
    person,
    you,
    onGround,
    reachable,
    onpick,
    onplace,
    onclose,
  }: {
    model: Model;
    person: BundlePerson;
    you: string | null;
    /** The ground is showing rather than the sky. */
    onGround: boolean;
    /** Whether a place is on the ground being visited. */
    reachable: (id: string) => boolean;
    onpick: (id: string) => void;
    onplace: (id: string) => void;
    onclose: () => void;
  } = $props();

  let heading: HTMLHeadingElement | undefined = $state();
  let sheet: Sheet | undefined = $state();

  export function focusHeading(): void {
    heading?.focus();
  }

  let family = $derived(model.family);
  let places = $derived(model.places[model.systemOf(person.id)]!);
  let place = $derived(lookup(places, person.place));
  let plate = $derived(plateOf(place));
  let relation = $derived(
    [relationLine(family, model.kinship, you, person), you ? model.kinship.through(you, person.id) : null].filter(Boolean).join(' '),
  );
  let dates = $derived(lifespan(person, model.loaded.manifest.family.dateStyle ?? 'day-month-year'));
  let chips = $derived(kinChips(family, person.id));
  let grades = $derived.by(() => {
    const out: { id: string; role: string; name: string; grade?: keyof typeof EVIDENCE_WORDS; note?: string }[] = [];
    for (const { id, evidence, note } of person.parents ?? []) {
      const parent = family.get(id);
      if (!parent || (!evidence && !note)) continue;
      const role = parent.sex === 'f' ? 'mother' : parent.sex === 'm' ? 'father' : 'parent';
      out.push({ id, role, name: parent.placeholder ? 'not yet named' : family.shortName(id), ...(evidence && { grade: evidence }), ...(note && { note }) });
    }
    return out;
  });
  let kin = $derived([...chips.parents, ...chips.carers, ...chips.partners, ...chips.siblings, ...chips.children, ...chips.raised]);
  let notes = $derived([
    ...chips.partners.flatMap((c) => (c.note ? [`${c.role.charAt(0).toUpperCase()}${c.role.slice(1)} ${chipName(c.id)}: ${c.note}`] : [])),
    ...chips.carers.flatMap((c) => (c.note ? [`Raised by ${chipName(c.id)}: ${c.note}`] : [])),
    ...chips.raised.flatMap((c) => (c.note ? [`Raised ${chipName(c.id)}: ${c.note}`] : [])),
  ]);

  let placeList = $derived(
    placesOf(person, places).map((id) => ({ id, name: places[id]!.name, located: locatable(places[id]), note: noteOf(person, id) })),
  );
  let mapped = $derived(placeList.some((p) => p.located && reachable(p.id)));

  $effect(() => {
    void person.id;
    sheet?.toTop();
  });

  // The name they went by, then any other names, under the full name.
  const knownAs = $derived(
    [...new Set([person.short ?? '', ...(person.aka ?? []).map((a) => a.name)])].filter((n) => n && n !== person.name),
  );
  const chipName = (id: string) => (family.get(id)?.placeholder ? 'not yet named' : family.briefName(id));
  const away = (id: string) => {
    const s = model.systemOf(id);
    return s === model.systemOf(person.id) ? '' : `in ${model.constellations[s]!.title}`;
  };
</script>

<Sheet labelledby="person-name" {onclose} bind:this={sheet}>
  <Plate
    backdrop={backdropFor(place && kindOf(place))}
    image={model.url(plate?.image)}
    credit={plate?.credit}
    caption={place?.name ?? ''}
    seed={person.id}
  />
  <div class="body">
    {#if relation}<p class="kicker">{relation}</p>{/if}
    <h2 id="person-name" tabindex="-1" bind:this={heading}>{person.name}</h2>
    {#if knownAs.length}<p class="aka">{knownAs.join(' · ')}</p>{/if}
    {#if dates || (place && !person.living)}
      <p class="dates">{[dates, person.living ? '' : (place?.name ?? '')].filter(Boolean).join(' · ')}</p>
    {/if}
    {#if person.tagline}<p class="tagline">{person.tagline}</p>{/if}

    {#if person.placeholder}
      <p class="thin">A place held open for someone whose name has not been found yet.</p>
    {:else if person.living}
      <p class="light living"><span class="dot" aria-hidden="true"></span>With us now. This story is theirs to tell.</p>
    {:else}
      <p class="light">
        <span class="bar" aria-hidden="true"><i class="l{person.light}"></i></span>{lightWords(person.light)}
      </p>
    {/if}
    {#if onGround && !mapped}<p class="unmapped">{GROUND_WORDS.noneOnMap}</p>{/if}

    {#if person.story?.length}
      <div class="story"><Paragraphs paragraphs={person.story} /></div>
    {:else if !person.living && !person.placeholder}
      <p class="thin">There is more to find. A record, a letter or a family memory would add to it.</p>
    {/if}

    {#if placeList.length}
      <h3>{GROUND_WORDS.places}</h3>
      <div class="chips">
        {#each placeList as p (p.id)}
          {#if p.located && reachable(p.id)}
            <button type="button" class:noted={p.note !== undefined} onclick={() => onplace(p.id)}
              >{p.name}{#if p.note}<span class="said">{p.note}</span>{/if}</button
            >
          {:else}
            <span class="chip" class:noted={p.note !== undefined}
              >{p.name}{#if !p.located}<em>{GROUND_WORDS.byName}</em>{/if}{#if p.note}<span class="said">{p.note}</span>{/if}</span
            >
          {/if}
        {/each}
      </div>
    {/if}

    <Papers {model} media={person.media ?? []} />

    {#if person.clippings?.length}
      <h3>From the papers</h3>
      {#each person.clippings as clip, i (i)}
        {@const href = clip.url ? safeHref(clip.url) : null}
        <blockquote class="clip">
          <div class="mast">
            <span>{clip.source}</span>
            <span>{[clip.date, clip.page ? `p. ${clip.page}` : ''].filter(Boolean).join(' · ')}</span>
          </div>
          <q>{clip.quote}</q>
          {#if href}<a {href} target="_blank" rel="noopener noreferrer">See the page ↗</a>{/if}
        </blockquote>
      {/each}
    {/if}

    {#if kin.length}
      <h3>Family</h3>
      <div class="chips">
        {#each kin as chip, i (i)}
          {@const where = away(chip.id)}
          <button type="button" onclick={() => onpick(chip.id)}
            ><small>{chip.role}</small>{chipName(chip.id)}{#if where}<em>{where}</em>{/if}</button
          >
        {/each}
      </div>
      {#each notes as note, i (i)}
        <p class="evidence">{note}</p>
      {/each}
    {/if}

    {#if person.evidenceNote || grades.length}
      <h3>How we know</h3>
      {#if person.evidenceNote}<p class="evidence">{person.evidenceNote}</p>{/if}
      {#each grades as g, i (i)}
        <p class="grade">{#if g.grade}<span class="pill {g.grade}">{EVIDENCE_WORDS[g.grade].label}</span>{/if}{g.name} as {g.role}{#if g.note}: {g.note}{/if}</p>
      {/each}
      {#each [...new Set(grades.flatMap((g) => g.grade ?? []))] as grade (grade)}
        <p class="evidence note">{EVIDENCE_WORDS[grade].label}: {EVIDENCE_WORDS[grade].note}</p>
      {/each}
    {/if}

    {#if person.wanted?.length}
      <h3>Still looking for</h3>
      <ul class="wanted">
        {#each person.wanted as w, i (i)}
          <li><b>{w.title}</b>{#if w.note}<span>{w.note}</span>{/if}</li>
        {/each}
      </ul>
    {/if}

    <Sources sources={person.sources ?? []} />
  </div>
</Sheet>

<style>
  .dates {
    margin: 0;
    color: var(--dim);
    font-style: italic;
    font-size: 15px;
  }
  .aka {
    margin: 0 0 6px;
    color: var(--dim);
    font-size: 16px;
  }
  .tagline {
    margin: 12px 0 0;
    font-size: 17px;
    line-height: 1.45;
  }
  .light {
    margin: 14px 0 2px;
    font-family: var(--sans);
    font-size: 11.5px;
    color: var(--dim);
    display: flex;
    gap: 10px;
    align-items: center;
    line-height: 1.35;
  }
  .bar {
    flex: 0 0 54px;
    height: 3px;
    border-radius: 2px;
    background: rgba(236, 230, 214, 0.13);
    overflow: hidden;
  }
  .bar i {
    display: block;
    height: 100%;
    background: linear-gradient(90deg, #8ea0c8, #fff3d2 60%, var(--gold));
  }
  .bar .l0 {
    width: 8%;
  }
  .bar .l1 {
    width: 30%;
  }
  .bar .l2 {
    width: 55%;
  }
  .bar .l3 {
    width: 80%;
  }
  .bar .l4 {
    width: 100%;
  }
  .dot {
    flex: 0 0 9px;
    height: 9px;
    border-radius: 50%;
    background: rgb(255, 214, 196);
    box-shadow: 0 0 8px rgba(255, 214, 196, 0.8);
  }
  .clip {
    background: #e9dfc6;
    color: #2a2114;
    padding: 14px 16px 12px;
    margin: 10px 0;
    border-radius: 2px;
    box-shadow: 0 6px 22px rgba(0, 0, 0, 0.5);
    transform: rotate(-0.4deg);
    font-family: Georgia, 'Times New Roman', serif;
  }
  .clip:nth-of-type(even) {
    transform: rotate(0.5deg);
  }
  .mast {
    font-size: 10px;
    letter-spacing: 0.14em;
    text-transform: uppercase;
    border-bottom: 1px solid rgba(42, 33, 20, 0.45);
    padding-bottom: 5px;
    margin-bottom: 8px;
    display: flex;
    justify-content: space-between;
    gap: 8px;
  }
  .clip q {
    display: block;
    font-size: 15.5px;
    line-height: 1.42;
    quotes: '“' '”';
  }
  .clip a {
    display: inline-block;
    margin-top: 8px;
    font-family: var(--sans);
    font-size: 11px;
    color: #6b4a14;
  }
  .chips + .evidence {
    margin-top: 12px;
  }
  .unmapped {
    margin: 10px 0 0;
    font-family: var(--sans);
    font-size: 12px;
    color: var(--dim);
  }
  .evidence,
  .grade {
    font-family: var(--sans);
    font-size: 12px;
    color: var(--dim);
    line-height: 1.55;
    margin: 0 0 8px;
  }
  .note {
    color: var(--faint);
  }
  .pill {
    display: inline-block;
    padding: 2px 8px;
    border-radius: 999px;
    border: 1px solid currentColor;
    font-size: 10px;
    letter-spacing: 0.1em;
    text-transform: uppercase;
    margin-right: 6px;
  }
  .pill.record {
    color: #9fd8a8;
  }
  .pill.published {
    color: #e8c77a;
  }
  .pill.inferred {
    color: #d9b98f;
  }
  .pill.trees {
    color: #e9a598;
  }
  .pill.family {
    color: #cdbdf2;
  }
  .wanted {
    margin: 0;
    padding-left: 18px;
    font-family: var(--sans);
    font-size: 12px;
    color: var(--dim);
    line-height: 1.6;
  }
  .wanted li {
    margin-bottom: 4px;
  }
  .wanted b {
    color: var(--ink);
    font-weight: 500;
  }
  .wanted span {
    display: block;
    color: var(--faint);
  }
</style>
