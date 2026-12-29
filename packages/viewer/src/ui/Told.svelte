<script lang="ts">
  import type { BundlePlace } from '@kinlight/schema';
  import { told } from '../core/places.js';
  import { GROUND_WORDS } from '../core/words.js';

  /** A small page after a place's name when it has its own story or papers, with words for a screen reader. */
  let { place }: { place: BundlePlace } = $props();
</script>

{#if told(place)}
  <svg class="told" viewBox="0 0 10 12" aria-hidden="true">
    <path d="M1.5 0.75h4.5l2.5 2.5v8h-7z M6 0.75v2.5h2.5" fill="none" stroke="currentColor" stroke-width="1" stroke-linejoin="round" />
    <path d="M3 5.5h4M3 7.5h4M3 9.5h2.5" stroke="currentColor" stroke-width="0.9" stroke-linecap="round" />
  </svg>
  <span class="visually-hidden">, {GROUND_WORDS.told(place)}</span>
{/if}

<style>
  .told {
    flex: 0 0 auto;
    width: 9px;
    height: 11px;
    margin-left: 1px;
    vertical-align: -1px;
    color: var(--gold);
    opacity: 0.85;
  }
</style>
