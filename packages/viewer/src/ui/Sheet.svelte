<script lang="ts">
  import type { Snippet } from 'svelte';

  /** The side panel on a wide screen and the sheet from the bottom on a narrow one, with the type its contents share. */
  let { labelledby, onclose, children }: { labelledby: string; onclose: () => void; children: Snippet } = $props();

  let element: HTMLElement | undefined = $state();

  export function toTop(): void {
    if (element) element.scrollTop = 0;
  }
</script>

<aside class="panel" aria-labelledby={labelledby} bind:this={element}>
  <button type="button" class="close" aria-label="Close" onclick={onclose}>×</button>
  {@render children()}
</aside>

<style>
  .panel {
    position: fixed;
    top: 0;
    right: 0;
    bottom: 0;
    width: 440px;
    max-width: 100vw;
    background: var(--panel);
    backdrop-filter: blur(14px);
    -webkit-backdrop-filter: blur(14px);
    border-left: 1px solid var(--rule);
    overflow-y: auto;
    overscroll-behavior: contain;
    z-index: 10;
    padding-right: var(--safe-right);
    animation: slide-in var(--slow) var(--ease);
  }
  @keyframes slide-in {
    from {
      transform: translateX(102%);
    }
  }
  .close {
    position: absolute;
    right: calc(12px + var(--safe-right));
    top: calc(10px + var(--safe-top));
    width: 36px;
    height: 36px;
    border-radius: 50%;
    border: 1px solid var(--rule);
    background: rgba(0, 0, 0, 0.45);
    color: var(--ink);
    font-size: 19px;
    line-height: 1;
    z-index: 2;
  }
  .panel :global(.body) {
    padding: 22px 26px calc(48px + var(--safe-bottom));
  }
  .panel :global(.kicker) {
    margin: 0;
    font-family: var(--sans);
    font-size: 10.5px;
    letter-spacing: 0.16em;
    text-transform: uppercase;
    color: var(--gold);
    line-height: 1.5;
  }
  .panel :global(h2) {
    margin: 8px 0 4px;
    font-weight: 400;
    font-size: 29px;
    line-height: 1.15;
    outline: none;
  }
  .panel :global(h3) {
    font-family: var(--sans);
    font-weight: 500;
    font-size: 10.5px;
    letter-spacing: 0.2em;
    text-transform: uppercase;
    color: var(--faint);
    margin: 26px 0 10px;
    border-top: 1px solid var(--rule);
    padding-top: 16px;
  }
  .panel :global(.thin) {
    font-size: 16px;
    line-height: 1.6;
    margin: 14px 0;
    color: var(--dim);
    font-style: italic;
  }
  .panel :global(.story p) {
    font-size: 16px;
    line-height: 1.6;
    margin: 14px 0;
  }
  .panel :global(.story a) {
    color: var(--gold);
  }
  .panel :global(.chips) {
    display: flex;
    flex-wrap: wrap;
    gap: 7px;
  }
  .panel :global(.chips button),
  .panel :global(.chips .chip) {
    font-size: 14px;
    color: var(--ink);
    background: rgba(255, 255, 255, 0.04);
    border: 1px solid var(--rule);
    border-radius: 999px;
    padding: 6px 12px;
  }
  .panel :global(.chips .chip) {
    color: var(--dim);
    border-style: dashed;
  }
  .panel :global(.chips button:hover) {
    border-color: var(--gold);
    color: var(--gold);
  }
  .panel :global(.chips em) {
    display: block;
    font-family: var(--sans);
    font-style: normal;
    font-size: 10px;
    letter-spacing: 0.06em;
    color: var(--gold);
    margin-top: 1px;
  }
  .panel :global(.chips .chip em) {
    color: var(--faint);
  }
  .panel :global(.chips:has(.noted)) {
    align-items: flex-start;
  }
  .panel :global(.chips .noted) {
    border-radius: 12px;
    text-align: left;
  }
  .panel :global(.chips .said) {
    display: block;
    margin-top: 2px;
    font-size: 13px;
    font-style: italic;
    line-height: 1.35;
    color: var(--dim);
  }
  .panel :global(.chips small) {
    color: var(--faint);
    font-family: var(--sans);
    font-size: 9.5px;
    letter-spacing: 0.1em;
    text-transform: uppercase;
    margin-right: 6px;
  }
  @media (max-width: 719px) {
    .panel {
      top: auto;
      left: 0;
      width: 100%;
      max-height: 62vh;
      border-left: 0;
      border-top: 1px solid var(--rule);
      border-radius: 14px 14px 0 0;
      padding-left: var(--safe-left);
      animation-name: rise;
    }
    @keyframes rise {
      from {
        transform: translateY(102%);
      }
    }
    .panel :global(.body) {
      padding: 18px 20px calc(40px + var(--safe-bottom));
    }
    .panel :global(h2) {
      font-size: 25px;
    }
  }
</style>
