<script lang="ts">
  import { RULES } from '../core/card.js';

  /** Lengths in inches. `out` is how far outside the box the heavier rule runs; negative is inside it. */
  let { width, height, out }: { width: number; height: number; out: number } = $props();

  let pad = $derived(Math.max(0, out) + RULES.outer);
  let rules = $derived([
    { out, weight: RULES.outer },
    { out: out - RULES.apart, weight: RULES.inner },
  ]);
</script>

<!-- SVG, because a CSS border is rounded to whole pixels, which would print both rules at one weight. -->
<svg viewBox="{-pad} {-pad} {width + 2 * pad} {height + 2 * pad}" style:left="{-pad}in" style:top="{-pad}in" style:width="{width + 2 * pad}in" style:height="{height + 2 * pad}in" aria-hidden="true">
  {#each rules as rule}
    <rect x={-rule.out} y={-rule.out} width={width + 2 * rule.out} height={height + 2 * rule.out} stroke-width={rule.weight} />
  {/each}
</svg>

<style>
  svg {
    position: absolute;
    overflow: visible;
  }
  rect {
    fill: none;
    stroke: var(--ink);
  }
</style>
