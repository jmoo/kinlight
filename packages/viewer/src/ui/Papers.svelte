<script lang="ts">
  import { type BundleMedia, safeHref } from '@kinlight/schema';
  import type { Model } from './model.js';

  /** A person's or a place's pictures, each opening full size, then the cards that only link out. */
  let { model, media }: { model: Model; media: readonly BundleMedia[] } = $props();

  let pictures = $derived(media.filter((m) => model.url(m.thumb ?? m.src)));
  /** Leaves out a picture that cannot be shown, and keeps its title and caption. */
  const hide = (event: Event) => ((event.currentTarget as HTMLElement).parentElement!.hidden = true);
  let cards = $derived(media.filter((m) => !model.url(m.thumb ?? m.src)));
</script>

{#if pictures.length || cards.length}
  <h3>Pictures and papers</h3>
  <div class="media">
    {#each pictures as m, i (i)}
      {@const thumb = model.url(m.thumb ?? m.src)!}
      {@const full = model.url(m.src) ?? thumb}
      <figure class="picture">
        <a href={full} target="_blank" rel="noopener noreferrer">
          <img src={thumb} alt={m.caption ? `${m.title}. ${m.caption}` : m.title} loading="lazy" onerror={hide} width={m.w} height={m.h} />
        </a>
        <figcaption>
          <b>{m.title}</b>
          {#if m.caption}{m.caption}{/if}
          {#if m.date || m.credit}<small>{[m.date, m.credit].filter(Boolean).join(' · ')}</small>{/if}
        </figcaption>
      </figure>
    {/each}
    {#each cards as m, i (i)}
      {@const href = m.url ? safeHref(m.url) : null}
      <div class="card">
        <b>{m.title}</b>
        {#if m.caption}<span>{m.caption}</span>{/if}
        {#if m.date || m.credit}<small>{[m.date, m.credit].filter(Boolean).join(' · ')}</small>{/if}
        {#if href}<a {href} target="_blank" rel="noopener noreferrer">Open ↗</a>{/if}
      </div>
    {/each}
  </div>
{/if}

<style>
  .media {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 10px;
  }
  .picture {
    grid-column: 1 / -1;
    margin: 0;
    border: 1px solid var(--rule);
    border-radius: 4px;
    overflow: hidden;
    background: #111;
  }
  .picture img {
    display: block;
    width: 100%;
    height: auto;
    max-height: 260px;
    object-fit: cover;
    filter: sepia(0.2) contrast(1.05);
  }
  .picture figcaption,
  .card {
    display: block;
    padding: 9px 12px 10px;
    font-family: var(--sans);
    font-size: 12px;
    color: var(--dim);
    line-height: 1.45;
  }
  .picture b,
  .card b {
    display: block;
    color: var(--ink);
    font-weight: 500;
    margin-bottom: 3px;
    font-size: 12.5px;
  }
  .picture small,
  .card small {
    display: block;
    margin-top: 4px;
    color: var(--faint);
  }
  .card {
    border: 1px dashed rgba(236, 230, 214, 0.28);
    border-radius: 4px;
    min-height: 92px;
    background: repeating-linear-gradient(135deg, rgba(255, 255, 255, 0.02) 0 8px, transparent 8px 16px);
  }
  .card span {
    display: block;
  }
  .card a {
    display: inline-block;
    margin-top: 6px;
  }
</style>
