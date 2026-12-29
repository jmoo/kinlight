<script lang="ts">
  import { type SiteConfig, safeHref } from '@kinlight/schema';
  import { onMount } from 'svelte';
  import { lifespan } from '../core/dates.js';
  import { quickStartUrl } from '../core/paths.js';
  import { count, DEMO_WORDS } from '../core/words.js';
  import { type Model, thumbnailOf } from './model.js';
  import Paragraphs from './Paragraphs.svelte';

  let {
    model,
    site,
    current,
    onclose,
    onpick,
    ontravel,
  }: {
    model: Model;
    site: SiteConfig;
    current: number;
    onclose: () => void;
    onpick: (id: string) => void;
    ontravel: (index: number) => void;
  } = $props();

  let dialog: HTMLElement;

  let family = $derived(model.loaded.manifest.family);
  let many = $derived(model.constellations.length > 1);
  let here = $derived(model.constellations[current]!);
  let counts = $derived(
    many
      ? {
          people: here.members.length,
          media: here.members.reduce((n, id) => n + (model.family.get(id)?.media?.length ?? 0), 0),
        }
      : model.loaded.manifest.counts,
  );
  let others = $derived(model.constellations.flatMap((c, index) => (index === current ? [] : [{ ...c, index }])));
  let links = $derived((family.links ?? []).flatMap((l) => {
    const href = safeHref(l.url);
    return href ? [{ label: l.label, href }] : [];
  }));
  let docs = $derived(site.docs ? safeHref(site.docs) : null);
  let repo = $derived(site.repo ? safeHref(site.repo) : null);
  let stories = $derived(
    here.start.map((id) => {
      const p = model.family.get(id)!;
      const thumb = thumbnailOf(p);
      return { id, name: p.name, dates: p.living ? '' : lifespan(p), tagline: p.tagline ?? '', thumb: thumb ? model.url(thumb.path) : null };
    }),
  );

  onMount(() => {
    const previous = document.activeElement as HTMLElement | null;
    dialog.focus();
    return () => previous?.focus?.();
  });

  function trap(e: KeyboardEvent): void {
    if (e.key === 'Escape') {
      e.stopPropagation();
      onclose();
      return;
    }
    if (e.key !== 'Tab') return;
    const focusable = [...dialog.querySelectorAll<HTMLElement>('a[href], button')];
    const head = focusable[0];
    const tail = focusable[focusable.length - 1];
    if (!head || !tail) return;
    if (e.shiftKey && document.activeElement === head) {
      e.preventDefault();
      tail.focus();
    } else if (!e.shiftKey && document.activeElement === tail) {
      e.preventDefault();
      head.focus();
    }
  }
</script>

<div class="veil" role="presentation" onclick={(e) => e.target === e.currentTarget && onclose()}>
  <div bind:this={dialog} class="splash" role="dialog" aria-modal="true" aria-labelledby="splash-title" tabindex="-1" onkeydown={trap}>
    <button type="button" class="close" aria-label="Close" title="Close" onclick={onclose}>×</button>
    {#if site.demo}
      <div class="intro">
        <p><b>{DEMO_WORDS.name}</b> {DEMO_WORDS.about}</p>
        <p>{DEMO_WORDS.example}</p>
        {#if docs || repo}
          <p class="links">
            {#if docs}<a class="pill" href={docs} target="_blank" rel="noopener noreferrer">{DEMO_WORDS.guide}</a>{/if}
            {#if repo}<a class="pill" href={repo} target="_blank" rel="noopener noreferrer">{DEMO_WORDS.source}</a>{/if}
            {#if docs}<a class="own" href={quickStartUrl(docs)} target="_blank" rel="noopener noreferrer">{DEMO_WORDS.own}</a>{/if}
          </p>
        {/if}
      </div>
    {/if}

    {#if many}<p class="sky-title">{family.title}</p>{/if}
    <h1 id="splash-title">{here.title}</h1>
    {#if here.subtitle}<p class="subtitle">{here.subtitle}</p>{/if}
    {#if site.demo && stories.length}<p class="begin">{DEMO_WORDS.begin}</p>{/if}
    {#if here.description?.length}<div class="description"><Paragraphs paragraphs={here.description} /></div>{/if}
    <p class="counts">
      {count(counts.people, 'person', 'people')}{#if counts.media}&ensp;·&ensp;{count(counts.media, 'picture', 'pictures')}{/if}
    </p>
    {#if many && family.description?.length}<div class="description sky"><Paragraphs paragraphs={family.description} /></div>{/if}
    {#if links.length}
      <p class="family-links">
        {#each links as l, i (i)}<a href={l.href} target="_blank" rel="noopener noreferrer">{l.label}</a>{/each}
      </p>
    {/if}

    {#if others.length}
      <h2>Also in this sky</h2>
      <ul class="others">
        {#each others as c (c.index)}
          <li>
            <button type="button" onclick={() => ontravel(c.index)}>
              <span class="text">
                <b>{c.title}</b>
                {#if c.subtitle}<small>{c.subtitle}</small>{/if}
                <span>{count(c.members.length, 'person', 'people')}</span>
              </span>
              <span class="go" aria-hidden="true">→</span>
            </button>
          </li>
        {/each}
      </ul>
    {/if}

    {#if stories.length}
      <h2>Stories to start with</h2>
      <ul class="stories">
        {#each stories as s, i (i)}
          <li>
            <button type="button" onclick={() => onpick(s.id)}>
              {#if s.thumb}<img src={s.thumb} alt="" loading="lazy" />{:else}<span class="glyph" aria-hidden="true">✦</span>{/if}
              <span class="text">
                <b>{s.name}</b>
                {#if s.dates}<small>{s.dates}</small>{/if}
                {#if s.tagline}<span>{s.tagline}</span>{/if}
              </span>
            </button>
          </li>
        {/each}
      </ul>
    {/if}

    <button type="button" class="enter" onclick={onclose}>Look at the sky</button>
  </div>
</div>

<style>
  .veil {
    position: fixed;
    inset: 0;
    z-index: 20;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: calc(16px + var(--safe-top)) calc(16px + var(--safe-right)) calc(16px + var(--safe-bottom)) calc(16px + var(--safe-left));
    background: rgba(2, 3, 8, 0.62);
    backdrop-filter: blur(3px);
    -webkit-backdrop-filter: blur(3px);
    animation: fade var(--quick) ease-out;
  }
  @keyframes fade {
    from {
      opacity: 0;
    }
  }
  .splash {
    width: min(620px, 100%);
    max-height: 100%;
    overflow-y: auto;
    overscroll-behavior: contain;
    padding: 30px 32px 28px;
    border: 1px solid var(--rule);
    border-radius: 12px;
    background: rgba(9, 11, 20, 0.94);
    box-shadow: 0 20px 60px rgba(0, 0, 0, 0.6);
    outline: none;
  }
  .close {
    position: sticky;
    top: -26px;
    float: right;
    z-index: 1;
    width: 28px;
    height: 28px;
    margin: -26px -29px 0 4px;
    border: 1px solid var(--rule);
    border-radius: 50%;
    background: rgba(9, 11, 20, 0.94);
    color: var(--dim);
    font-size: 17px;
    line-height: 1;
    padding: 0;
    cursor: pointer;
  }
  .close:hover,
  .close:focus-visible {
    color: #fff;
  }
  .intro {
    margin: -6px 0 22px;
    padding: 0 0 18px;
    border-bottom: 1px solid var(--rule);
    font-family: var(--sans);
    font-size: 13.5px;
    line-height: 1.55;
    color: var(--dim);
  }
  .intro p {
    margin: 0 0 8px;
  }
  .intro b {
    color: var(--ink);
    font-weight: 500;
  }
  .links {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 10px 12px;
  }
  .intro p.links {
    margin: 14px 0 0;
  }
  .pill {
    padding: 6px 14px;
    border: 1px solid var(--rule);
    border-radius: 999px;
    background: rgba(255, 255, 255, 0.03);
    text-decoration: none;
  }
  .pill:hover {
    border-color: var(--gold);
  }
  .own {
    font-size: 12.5px;
    color: var(--dim);
  }
  .own:hover {
    color: var(--ink);
  }
  .begin {
    margin: 12px 0 0;
    font-family: var(--sans);
    font-size: 13.5px;
    line-height: 1.55;
    color: var(--dim);
  }
  .sky-title {
    margin: 0 0 8px;
    font-family: var(--sans);
    font-size: 10.5px;
    letter-spacing: 0.2em;
    text-transform: uppercase;
    color: var(--faint);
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
  .description :global(p) {
    font-size: 16px;
    line-height: 1.6;
    margin: 14px 0 0;
  }
  .description.sky :global(p) {
    font-size: 14px;
    color: var(--dim);
  }
  .counts,
  .family-links {
    margin: 14px 0 0;
    font-family: var(--sans);
    font-size: 11px;
    letter-spacing: 0.12em;
    text-transform: uppercase;
    color: var(--faint);
  }
  .family-links {
    display: flex;
    gap: 14px;
    flex-wrap: wrap;
    text-transform: none;
    letter-spacing: 0.02em;
    font-size: 12.5px;
  }
  h2 {
    margin: 24px 0 10px;
    font-family: var(--sans);
    font-weight: 500;
    font-size: 10.5px;
    letter-spacing: 0.2em;
    text-transform: uppercase;
    color: var(--faint);
  }
  .others {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: 8px;
  }
  .others button {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 12px;
    width: 100%;
    padding: 10px 12px;
    text-align: left;
    border: 1px solid var(--rule);
    border-radius: 8px;
    background: rgba(255, 255, 255, 0.03);
    color: var(--ink);
  }
  .others button:hover {
    border-color: var(--gold);
  }
  .go {
    color: var(--gold);
  }
  .stories {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(250px, 1fr));
    gap: 8px;
  }
  .stories button {
    display: flex;
    gap: 12px;
    width: 100%;
    height: 100%;
    padding: 10px;
    text-align: left;
    border: 1px solid var(--rule);
    border-radius: 8px;
    background: rgba(255, 255, 255, 0.03);
    color: var(--ink);
  }
  .stories button:hover {
    border-color: var(--gold);
  }
  .stories img,
  .glyph {
    flex: 0 0 56px;
    width: 56px;
    height: 56px;
    border-radius: 4px;
    object-fit: cover;
  }
  .glyph {
    display: flex;
    align-items: center;
    justify-content: center;
    color: var(--gold);
    background: rgba(243, 201, 105, 0.06);
  }
  .text {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
  }
  .text b {
    font-weight: 400;
    font-size: 15.5px;
  }
  .text small {
    font-style: italic;
    color: var(--dim);
    font-size: 12.5px;
  }
  .text span {
    font-family: var(--sans);
    font-size: 12px;
    color: var(--dim);
    line-height: 1.4;
  }
  .enter {
    display: block;
    margin: 24px auto 0;
    padding: 10px 26px;
    border: 1px solid rgba(243, 201, 105, 0.6);
    border-radius: 999px;
    background: rgba(243, 201, 105, 0.12);
    color: var(--gold);
    font-family: var(--sans);
    font-size: 13px;
    letter-spacing: 0.12em;
    text-transform: uppercase;
  }
  .enter:hover {
    background: rgba(243, 201, 105, 0.2);
  }
  @media (max-width: 719px) {
    .splash {
      padding: 22px 20px 20px;
    }
    h1 {
      font-size: 19px;
    }
    .close {
      top: -18px;
      margin: -18px -16px 0 4px;
    }
  }
</style>
