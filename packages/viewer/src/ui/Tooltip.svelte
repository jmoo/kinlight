<script lang="ts">
  let { x, y, name, line, tagline }: { x: number; y: number; name: string; line: string; tagline: string } = $props();
  let left = $derived(Math.min(x + 16, innerWidth - 300));
  let top = $derived(Math.min(y + 16, innerHeight - 110));
</script>

<div class="tip" style:left="{left}px" style:top="{top}px" aria-hidden="true">
  <b>{name}</b>
  {#if line}<span>{line}</span>{/if}
  {#if tagline}<span>{tagline}</span>{/if}
</div>

<style>
  .tip {
    position: fixed;
    pointer-events: none;
    background: rgba(8, 10, 18, 0.94);
    border: 1px solid var(--rule);
    border-radius: 6px;
    padding: 8px 11px;
    font-size: 13.5px;
    max-width: 280px;
    z-index: 5;
  }
  b {
    font-weight: 400;
    font-size: 15px;
  }
  span {
    display: block;
    color: var(--dim);
    font-size: 12.5px;
    margin-top: 2px;
    line-height: 1.35;
  }
</style>
