<script lang="ts">
  import { safeHref } from '@kinlight/schema';

  let { repo }: { repo: string | undefined } = $props();
  let href = $derived(repo ? safeHref(repo) : null);
</script>

<div class="made">
  {#if href}
    <a {href} target="_blank" rel="noopener noreferrer">Made with Kinlight</a>
  {:else}
    Made with Kinlight
  {/if}
</div>

<style>
  .made {
    position: fixed;
    left: calc(12px + var(--safe-left));
    bottom: calc(6px + var(--safe-bottom));
    z-index: 3;
    font-family: var(--sans);
    font-size: 10.5px;
    letter-spacing: 0.08em;
    color: var(--faint);
    text-shadow: 0 0 4px #000;
  }
  a {
    color: inherit;
    text-decoration: none;
  }
  a:hover {
    color: var(--ink);
    text-decoration: underline;
  }
</style>
