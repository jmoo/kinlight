<script lang="ts">
  import type { PlaceKind } from '@kinlight/schema';
  import { FAINT, MARK_GRID, MARK_STROKE, MARKS } from '../ground/marks.js';

  let { kind }: { kind: PlaceKind } = $props();
  let mark = $derived(MARKS[kind]);
</script>

<svg class="mark" viewBox="0 0 {MARK_GRID} {MARK_GRID}" aria-hidden="true">
  {#if mark.faint}<path d={mark.faint} fill="currentColor" fill-opacity={FAINT} fill-rule="evenodd" />{/if}
  {#if mark.fill}<path d={mark.fill} fill="currentColor" fill-rule="evenodd" />{/if}
  {#if mark.stroke}<path d={mark.stroke} fill="none" stroke="currentColor" stroke-width={MARK_STROKE} stroke-linecap="round" stroke-linejoin="round" />{/if}
</svg>

<style>
  .mark {
    flex: 0 0 auto;
    width: 13px;
    height: 13px;
    vertical-align: -2px;
  }
</style>
