<script lang="ts">
  import { LIGHT_COLORS, LINEAGE_COLORS, LIVING_COLOR, LIVING_LEVEL } from '../sky/palette.js';
  import { Sprites } from '../sky/sprites.js';

  /** `box` is the legend's element. */
  let { hue, cared, height = $bindable(0), box = $bindable() }: { hue: 'light' | 'lineage'; cared: boolean; height?: number; box?: HTMLDivElement } = $props();

  let open = $state(false);
  let canvas = $state<HTMLCanvasElement>();

  $effect(() => {
    if (!canvas) return;
    const dpr = Math.min(2, devicePixelRatio || 1);
    const sprites = new Sprites(dpr);
    const c = canvas.getContext('2d');
    if (!c) return;
    canvas.width = 250 * dpr;
    canvas.height = 34 * dpr;
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.clearRect(0, 0, 250, 34);
    c.globalCompositeOperation = 'lighter';
    const draw = (x: number, color: readonly [number, number, number], level: number, spikes: boolean) => {
      const s = sprites.get(color, level, spikes);
      const r = s.radius * 0.9;
      c.drawImage(s.image, x - r, 17 - r, 2 * r, 2 * r);
    };
    for (let i = 0; i < 5; i++) {
      const color = hue === 'lineage' ? LINEAGE_COLORS[i]! : LIGHT_COLORS[i]!;
      draw(18 + i * 38, color, i, i >= 3);
    }
    draw(222, LIVING_COLOR, LIVING_LEVEL, false);
  });
</script>

<div class="legend" class:open bind:offsetHeight={height} bind:this={box}>
  <button type="button" aria-expanded={open} onclick={() => (open = !open)}>Legend <span aria-hidden="true">{open ? '–' : '+'}</span></button>
  {#if open}
  <div class="key" aria-hidden="true">
  <canvas bind:this={canvas}></canvas>
  <div class="scale"><span class="range"><em>a name</em> → <em>a whole life</em></span><span class="now">with us now</span></div>
  <div class="what">how much of each story has reached us</div>
  <div class="row">
    <span><svg width="30" height="6"><line x1="0" y1="3" x2="30" y2="3" stroke="#cfc9b8" stroke-width="1" /></svg> parent</span>
    <span><svg width="30" height="6"><line x1="0" y1="3" x2="30" y2="3" stroke="#cfc9b8" stroke-width="1" stroke-dasharray="5 4" /></svg> published, inferred or told</span>
    <span><svg width="30" height="6"><line x1="0" y1="3" x2="30" y2="3" stroke="#cfc9b8" stroke-width="1" stroke-dasharray="1 4" /></svg> family trees only</span>
    <span><svg width="30" height="10"><path d="M1 2 Q15 12 29 2" fill="none" stroke="#e9a79a" stroke-width="1.1" /></svg> couple</span>
    {#if cared}
      <span><svg width="30" height="6"><line x1="0" y1="3" x2="30" y2="3" stroke="#8ccec4" stroke-width="1.1" stroke-dasharray="7 3 1.5 3" /></svg> raised by</span>
    {/if}
  </div>
  </div>
  {/if}
</div>

<style>
  .legend {
    position: fixed;
    right: calc(16px + var(--safe-right));
    bottom: calc(16px + var(--safe-bottom));
    border-radius: 8px;
    background: rgba(4, 5, 11, 0.7);
    font-family: var(--sans);
    font-size: 10.5px;
    letter-spacing: 0.05em;
    color: var(--dim);
    text-align: right;
    max-width: 360px;
    z-index: 2;
  }
  button {
    display: block;
    margin-left: auto;
    padding: 7px 11px;
    border: 0;
    background: none;
    font: inherit;
    letter-spacing: 0.14em;
    text-transform: uppercase;
    color: var(--dim);
    cursor: pointer;
  }
  button:hover,
  button:focus-visible {
    color: var(--ink, #fff);
  }
  .key {
    padding: 0 11px 9px;
    pointer-events: none;
  }
  canvas {
    display: block;
    margin-left: auto;
    width: 250px;
    height: 34px;
  }
  .scale {
    display: flex;
    justify-content: flex-end;
    width: 250px;
    margin-left: auto;
  }
  .range {
    width: 190px;
    text-align: center;
  }
  .now {
    width: 60px;
    text-align: center;
  }
  .what {
    margin-top: 3px;
  }
  em {
    font-style: normal;
    color: var(--faint);
  }
  .row {
    display: flex;
    gap: 11px;
    justify-content: flex-end;
    margin-top: 6px;
    align-items: center;
    flex-wrap: wrap;
  }
  svg {
    vertical-align: middle;
  }
</style>
