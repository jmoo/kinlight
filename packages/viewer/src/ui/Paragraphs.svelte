<script lang="ts">
  import { parseInline } from '../core/markdown.js';
  import InlineText from './InlineText.svelte';

  let { paragraphs }: { paragraphs: readonly string[] } = $props();
  let parsed = $derived(paragraphs.map((p) => parseInline(p)));
</script>

{#each parsed as nodes, i (i)}
  <p><InlineText {nodes} /></p>
{/each}
