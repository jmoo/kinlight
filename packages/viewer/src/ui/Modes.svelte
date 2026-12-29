<script lang="ts">
  import type { Mode } from '../core/layout.js';

  /** `short` uses the briefer labels, for a narrow screen. */
  let { mode = $bindable(), short = false }: { mode: Mode; short?: boolean } = $props();

  const MODES: { mode: Mode; label: string; brief?: string; title: string }[] = [
    { mode: 'dome', label: 'Dome', title: 'Generations, from the nearest overhead to the oldest at the edge' },
    { mode: 'plani', label: 'Planisphere', brief: 'Plan', title: 'Years, from the oldest at the rim to the newest at the center' },
    { mode: 'tree', label: 'Tree', title: 'A family tree: a row for each generation, the oldest at the top' },
  ];
</script>

<div class="modes" role="group" aria-label="Arrange the sky">
  {#each MODES as m (m.mode)}
    <button type="button" aria-pressed={mode === m.mode} title={m.title} onclick={() => (mode = m.mode)}>{short ? (m.brief ?? m.label) : m.label}</button>
  {/each}
</div>

<style>
  .modes {
    display: flex;
    border: 1px solid var(--rule);
    border-radius: 999px;
    background: rgba(8, 10, 18, 0.6);
    backdrop-filter: blur(8px);
    -webkit-backdrop-filter: blur(8px);
    padding: 3px;
  }
  button {
    border: 0;
    background: none;
    color: var(--dim);
    padding: 7px 16px;
    border-radius: 999px;
    font-size: 13px;
    letter-spacing: 0.14em;
    text-transform: uppercase;
  }
  button[aria-pressed='true'] {
    background: rgba(243, 201, 105, 0.14);
    color: var(--gold);
  }
  button:hover {
    color: var(--ink);
  }
  @media (max-width: 1100px) {
    button {
      padding: 7px 11px;
      font-size: 12px;
      letter-spacing: 0.1em;
    }
  }
  @media (max-width: 360px) {
    button {
      padding: 7px 7px;
      font-size: 11px;
      letter-spacing: 0.06em;
    }
  }
</style>
