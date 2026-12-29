<script lang="ts">
  import { type SourceRef, safeHref } from '@kinlight/schema';

  let { sources }: { sources: readonly SourceRef[] } = $props();
</script>

{#if sources.length}
  <h3>Sources</h3>
  <ol class="sources">
    {#each sources as s, i (i)}
      {@const href = s.url ? safeHref(s.url) : null}
      <li>
        {#if href}<a {href} target="_blank" rel="noopener noreferrer">{s.title}</a>{:else}{s.title}{/if}
        {#if s.note}<span>{s.note}</span>{/if}
      </li>
    {/each}
  </ol>
{/if}

<style>
  .sources {
    margin: 0;
    padding-left: 18px;
    font-family: var(--sans);
    font-size: 12px;
    color: var(--dim);
    line-height: 1.6;
  }
  li {
    margin-bottom: 4px;
  }
  span {
    display: block;
    color: var(--faint);
  }
  a {
    color: var(--ink);
  }
</style>
