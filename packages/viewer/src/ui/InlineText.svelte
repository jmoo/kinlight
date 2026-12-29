<script lang="ts">
  import type { Inline } from '../core/markdown.js';
  import { useFollow } from './follow.js';
  import InlineText from './InlineText.svelte';

  let { nodes }: { nodes: Inline[] } = $props();
  const follow = useFollow();
</script>

{#each nodes as node, i (i)}{#if node.type === 'text'}{node.text}{:else if node.type === 'em'}<em><InlineText nodes={node.children} /></em>{:else if node.type === 'strong'}<strong><InlineText nodes={node.children} /></strong>{:else if node.type === 'ref'}{@const go = follow?.(node.kind, node.id)}{#if go}<button type="button" class="ref" onclick={go}><InlineText nodes={node.children} /></button>{:else}<InlineText nodes={node.children} />{/if}{:else}<a href={node.href} target="_blank" rel="noopener noreferrer"><InlineText nodes={node.children} /></a>{/if}{/each}

<style>
  .ref {
    display: inline;
    padding: 0;
    border: 0;
    background: none;
    text-align: inherit;
    text-decoration: underline dotted var(--gold);
    text-decoration-thickness: 1px;
    text-underline-offset: 3px;
  }
  .ref:hover {
    color: var(--gold);
  }
</style>
