<script lang="ts">
  import { onMount, tick } from 'svelte';
  import { cardAddress, CardError, fitWords, layoutCard, readCard, TOO_LONG, typedAddress, type CardLayout } from '../core/card.js';
  import { load, LoadError } from '../core/load.js';
  import { codeSide, codeVersion, starCode, type StarCode } from '../core/starcode.js';
  import { skyPicture } from '../sky/picture.js';
  import { backdropFor } from '../sky/scenes.js';
  import DoubleRule from './DoubleRule.svelte';
  import { buildModel } from './model.js';

  interface Card {
    layout: CardLayout;
    bleed: number;
    sky: string;
    title: string;
    subtitle: string | undefined;
    code: StarCode | null;
    address: { host: string; path: string } | null;
  }

  /** The sky is drawn at least this fine, in pixels per printed inch. */
  const DENSITY = 300;
  /** How small the title may be set, beside its usual size, before it wraps. */
  const WRAP_BELOW = 0.6;

  let card = $state.raw<Card | null>(null);
  let failure = $state<string | null>(null);
  /** The title's size beside its usual one. */
  let shrink = $state(1);
  let words = $state<HTMLElement>();
  let picture = $state<HTMLImageElement>();
  let typed = $state<HTMLElement>();

  async function draw(): Promise<Card> {
    const request = readCard(new URL(location.href).searchParams);
    // The page is served one folder below the viewer, and the bundle is beside the viewer.
    const model = buildModel(await load({ href: new URL('../', location.href).href, fetch: (input, init) => fetch(input, init) }));
    const system = request.constellation === null ? 0 : model.constellations.findIndex((c) => c.id === request.constellation);
    const constellation = model.constellations[system];
    if (!constellation) throw new CardError(`There is no constellation \`${request.constellation}\` in this family.`);

    const site = request.url;
    let code: StarCode | null = null;
    let version = 0;
    if (site !== null) {
      // Every constellation's card gets a code of one size, so a family's cards match.
      version = Math.max(...model.constellations.map((c) => codeVersion(cardAddress(site, c.id))));
      code = starCode(cardAddress(site, constellation.id), version);
    }
    const layout = layoutCard(request.width, request.height, code && codeSide(version));
    const home = constellation.home ? model.family.data.places[constellation.home] : undefined;
    const canvas = skyPicture(
      model.scene,
      model.layout.positions.dome,
      system,
      backdropFor(home?.kind),
      layout.sky.width / layout.sky.height,
      layout.sky.width * DENSITY,
    );
    const png = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
    if (!png) throw new CardError('This browser could not draw a sky this large. Use a smaller size.');
    return {
      layout,
      bleed: request.bleed,
      sky: URL.createObjectURL(png),
      title: request.title ?? constellation.title,
      subtitle: (request.subtitle ?? constellation.subtitle) || undefined,
      code,
      address: site === null ? null : typedAddress(site),
    };
  }

  /** Sets the paper to the card's size. Added through the style sheet's own object: the page's policy allows no inline styles. */
  function setPaper({ layout, bleed }: Card): void {
    document.styleSheets[0]!.insertRule(`@page { size: ${layout.width + 2 * bleed}in ${layout.height + 2 * bleed}in; margin: 0; }`);
  }

  /** Whoever prints this page waits for `data-card` on the root element: `ready`, or `failed` with the reason in the page's alert. */
  onMount(async () => {
    try {
      const drawn = await draw();
      setPaper(drawn);
      card = drawn;
      await tick();
      await document.fonts.ready;
      if (typed && typed.offsetWidth > picture!.clientWidth) throw new CardError(TOO_LONG);
      await fitWords(words!, (size) => {
        shrink = size;
        return tick();
      });
      await picture!.decode();
      document.title = drawn.title;
      document.documentElement.dataset.card = 'ready';
    } catch (error) {
      card = null;
      if (error instanceof CardError) failure = error.message;
      else if (error instanceof LoadError) failure = `The family could not be read (${error.failure.kind === 'unreadable' ? error.failure.detail : error.failure.kind}).`;
      else failure = `The card could not be drawn: ${String(error)}`;
      await tick();
      document.documentElement.dataset.card = 'failed';
    }
  });

  const inches = (n: number) => `${n}in`;
</script>

{#if failure}
  <p class="note" role="alert">{failure}</p>
{:else if card}
  {@const { layout, bleed, code, address } = card}
  <main style:width={inches(layout.width + 2 * bleed)} style:height={inches(layout.height + 2 * bleed)}>
    <div class="trim" style:left={inches(bleed)} style:top={inches(bleed)}>
      <div class="box" style:left={inches(layout.sky.x)} style:top={inches(layout.sky.y)} style:width={inches(layout.sky.width)} style:height={inches(layout.sky.height)}>
        <img bind:this={picture} src={card.sky} alt="" />
        <DoubleRule width={layout.sky.width} height={layout.sky.height} out={layout.skyFrame} />
      </div>
      <div class="box words" style:left={inches(layout.words.x)} style:top={inches(layout.words.y)} style:width={inches(layout.words.width)} style:height={inches(layout.words.height)}>
        <div bind:this={words}>
          <h1 class:wrap={shrink < WRAP_BELOW} style:font-size="{layout.type.title * shrink}pt">{card.title}</h1>
          {#if card.subtitle}
            <p style:font-size="{layout.type.subtitle * Math.max(shrink, 0.8)}pt" style:margin-top={inches(layout.type.title * 0.0055 * shrink)}>{card.subtitle}</p>
          {/if}
        </div>
      </div>
      {#if code && address && layout.code}
        <div class="box" style:left={inches(layout.code.x)} style:top={inches(layout.code.y)} style:width={inches(layout.code.side)} style:height={inches(layout.code.side)}>
          <svg viewBox="0 0 {code.side} {code.side}" aria-hidden="true">
            <path d={code.stars} />
            {#each code.rings as ring}
              <circle cx={ring.x} cy={ring.y} r={ring.r} />
            {/each}
          </svg>
          <DoubleRule width={layout.code.side} height={layout.code.side} out={-layout.code.inset} />
          <div
            bind:this={typed}
            class="address"
            style:top={inches(layout.code.side + layout.addressGap + layout.code.inset)}
            style:right={inches(layout.code.inset)}
            style:min-width={inches(layout.code.side - 2 * layout.code.inset)}
            style:font-size="{layout.type.address}pt"
          >
            <span>{address.host}</span>{address.path}
          </div>
        </div>
      {/if}
    </div>
  </main>
  <p class="note">To keep this card, choose Print in your browser, then Save as PDF. The page sets its own paper size; leave margins at none and the scale at 100%.</p>
{:else}
  <p class="note" role="status">Drawing the card…</p>
{/if}

<style>
  main {
    position: relative;
    overflow: hidden;
    background: var(--paper);
    /* Fills the last part of a pixel where a size is not a whole number of them. */
    box-shadow: 0 0 0 1px var(--paper);
  }
  .trim,
  .box {
    position: absolute;
  }
  img,
  svg {
    display: block;
    width: 100%;
    height: 100%;
  }
  path {
    fill: var(--ink);
  }
  circle {
    fill: none;
    stroke: var(--ink);
    stroke-width: 1;
  }
  .words {
    display: flex;
    flex-direction: column;
    justify-content: center;
  }
  h1 {
    margin: 0;
    font-weight: 400;
    letter-spacing: 0.34em;
    line-height: 1.1;
    text-transform: uppercase;
    white-space: nowrap;
  }
  h1.wrap {
    white-space: normal;
    text-wrap: balance;
  }
  .words p {
    margin: 0;
    color: var(--soft);
    font-style: italic;
    text-wrap: balance;
  }
  /* Centered under the code; an address wider than the code keeps to the right margin. */
  .address {
    position: absolute;
    width: max-content;
    padding-left: 0.14em;
    color: var(--soft);
    font-family: var(--sans);
    letter-spacing: 0.14em;
    text-align: center;
  }
  .address span {
    text-transform: uppercase;
  }
  .note {
    max-width: 40rem;
    margin: 1.5rem;
  }
  @media print {
    .note {
      display: none;
    }
  }
</style>
