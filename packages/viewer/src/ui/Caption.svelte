<script lang="ts">
  /** `lift` raises the caption by that many pixels, to clear controls beneath it. `box` is the caption's element. */
  let { where, when, lift = 0, box = $bindable() }: { where: string; when: string; lift?: number; box?: HTMLDivElement } = $props();
</script>

<div class="caption" aria-hidden="true" style:margin-bottom="{lift}px" bind:this={box}>
  {#if where}<div class="where">{where}</div>{/if}
  {#if when}<div class="when">{when}</div>{/if}
</div>

<style>
  .caption {
    position: fixed;
    left: calc(28px + var(--safe-left));
    bottom: calc(30px + var(--safe-bottom));
    pointer-events: none;
    text-shadow:
      0 1px 12px #000,
      0 0 3px #000;
    z-index: 2;
  }
  .where {
    font-size: 25px;
    font-style: italic;
  }
  .when {
    font-family: var(--sans);
    font-size: 11px;
    letter-spacing: 0.2em;
    text-transform: uppercase;
    color: var(--dim);
    margin-top: 4px;
  }
  @media (max-width: 719px), (max-height: 499px) {
    .caption {
      left: calc(16px + var(--safe-left));
      bottom: calc(24px + var(--safe-bottom));
    }
    .where {
      font-size: 19px;
    }
  }
</style>
