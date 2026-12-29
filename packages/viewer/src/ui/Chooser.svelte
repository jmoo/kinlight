<script lang="ts">
  import { onMount } from 'svelte';
  import { sketch } from '../core/arrival.js';
  import { parseInline } from '../core/markdown.js';
  import { ARRIVAL_WORDS } from '../core/words.js';
  import InlineText from './InlineText.svelte';
  import type { Model } from './model.js';

  let { model, onchoose }: { model: Model; onchoose: (index: number) => void } = $props();

  let list: HTMLUListElement;

  let family = $derived(model.loaded.manifest.family);
  let cards = $derived(
    model.constellations.map((c, index) => {
      const first = c.description?.[0];
      return {
        id: c.id,
        index,
        title: c.title,
        subtitle: c.subtitle,
        description: first ? parseInline(first) : null,
        people: ARRIVAL_WORDS.people(c.members.length),
        stars: sketch(model.layout.positions.dome, model.layout.systems[index]!.members, (i) => model.scene.stars[i]!.light),
      };
    }),
  );

  /** Radius and opacity of a picture's dot at each light level, in viewBox units of 100. */
  const DOT = [0.7, 0.9, 1.15, 1.45, 1.8];
  const GLOW = [0.35, 0.5, 0.65, 0.85, 1];

  onMount(() => {
    list.querySelector<HTMLButtonElement>('button')?.focus();
  });
</script>

<main class="chooser">
  <header>
    <h1>{family.title}</h1>
    {#if family.subtitle}<p class="subtitle">{family.subtitle}</p>{/if}
    <p class="share">{ARRIVAL_WORDS.share(cards.length)}</p>
  </header>

  <ul bind:this={list} aria-label={ARRIVAL_WORDS.list}>
    {#each cards as card (card.index)}
      <li class="card">
        <svg class="picture" viewBox="-4 -4 108 108" aria-hidden="true">
          {#each card.stars as s, i (i)}
            <circle cx={s.x * 100} cy={s.y * 100} r={DOT[s.level]} opacity={GLOW[s.level]} class:bright={s.level >= 3} />
          {/each}
        </svg>
        <button
          type="button"
          class="choose"
          aria-describedby="{card.description ? `card-${card.index}-about ` : ''}card-{card.index}-people"
          onclick={() => onchoose(card.index)}
        >
          <b>{card.title}</b>
          {#if card.subtitle}<small>{card.subtitle}</small>{/if}
        </button>
        {#if card.description}<p class="about" id="card-{card.index}-about"><InlineText nodes={card.description} /></p>{/if}
        <p class="foot">
          <span id="card-{card.index}-people">{card.people}</span>
          <span class="enter" aria-hidden="true">{ARRIVAL_WORDS.enter}</span>
        </p>
      </li>
    {/each}
  </ul>

  <p class="remember">{ARRIVAL_WORDS.remember}</p>
</main>

<style>
  .chooser {
    position: fixed;
    inset: 0;
    z-index: 2;
    overflow-y: auto;
    overscroll-behavior: contain;
    padding: calc(40px + var(--safe-top)) calc(24px + var(--safe-right)) calc(40px + var(--safe-bottom)) calc(24px + var(--safe-left));
    background: var(--ground);
  }
  header {
    max-width: 620px;
    margin: 0 auto 28px;
    text-align: center;
  }
  h1 {
    margin: 0;
    font-weight: 400;
    font-size: 24px;
    letter-spacing: 0.28em;
    text-transform: uppercase;
  }
  .subtitle {
    margin: 6px 0 0;
    font-style: italic;
    color: var(--dim);
    font-size: 15px;
  }
  .share {
    margin: 18px 0 0;
    font-size: 16px;
    line-height: 1.6;
  }
  ul {
    list-style: none;
    margin: 0 auto;
    padding: 0;
    max-width: 1100px;
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(260px, 340px));
    justify-content: center;
    gap: 16px;
  }
  .card {
    position: relative;
    display: flex;
    flex-direction: column;
    padding: 18px 20px 16px;
    border: 1px solid var(--rule);
    border-radius: 12px;
    background: rgba(9, 11, 20, 0.94);
    box-shadow: 0 20px 60px rgba(0, 0, 0, 0.6);
  }
  .card:hover,
  .card:has(.choose:focus-visible) {
    border-color: var(--gold);
  }
  .card:has(.choose:focus-visible) {
    outline: 2px solid var(--gold);
    outline-offset: 2px;
  }
  .picture {
    display: block;
    width: 100%;
    height: 150px;
    margin-bottom: 14px;
  }
  circle {
    fill: var(--ink);
  }
  circle.bright {
    fill: var(--gold);
  }
  .choose {
    display: flex;
    flex-direction: column;
    gap: 4px;
    padding: 0;
    border: 0;
    background: none;
    text-align: left;
    color: var(--ink);
  }
  .choose:focus-visible {
    outline: none;
  }
  /* The whole card answers a click; links in the description sit above it. */
  .choose::after {
    content: '';
    position: absolute;
    inset: 0;
    border-radius: 12px;
  }
  .choose b {
    font-weight: 400;
    font-size: 19px;
    letter-spacing: 0.12em;
    text-transform: uppercase;
  }
  .choose small {
    font-style: italic;
    color: var(--dim);
    font-size: 14px;
  }
  .about {
    margin: 10px 0 0;
    font-size: 15px;
    line-height: 1.55;
  }
  .about :global(a),
  .about :global(button) {
    position: relative;
    z-index: 1;
  }
  .foot {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    margin: auto 0 0;
    padding-top: 16px;
    font-family: var(--sans);
    font-size: 11px;
    letter-spacing: 0.12em;
    text-transform: uppercase;
    color: var(--faint);
  }
  .enter {
    padding: 8px 22px;
    border: 1px solid rgba(243, 201, 105, 0.6);
    border-radius: 999px;
    background: rgba(243, 201, 105, 0.12);
    color: var(--gold);
    font-size: 13px;
  }
  .card:hover .enter,
  .card:has(.choose:focus-visible) .enter {
    background: rgba(243, 201, 105, 0.2);
  }
  .remember {
    margin: 28px auto 0;
    text-align: center;
    font-family: var(--sans);
    font-size: 12.5px;
    letter-spacing: 0.02em;
    color: var(--faint);
  }
  @media (max-width: 719px) {
    .chooser {
      padding: calc(24px + var(--safe-top)) calc(14px + var(--safe-right)) calc(36px + var(--safe-bottom)) calc(14px + var(--safe-left));
    }
    h1 {
      font-size: 19px;
    }
    ul {
      grid-template-columns: 1fr;
    }
    .picture {
      height: 110px;
    }
  }
</style>
