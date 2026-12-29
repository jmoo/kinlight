<script lang="ts">
  import type { Failure } from '../core/load.js';

  let { failure, retry }: { failure: Failure | null; retry: () => void } = $props();

  const MESSAGES: Record<Failure['kind'], { title: string; body: string; retry?: boolean }> = {
    missing: {
      title: 'There is no family here yet.',
      body: 'Whoever is setting up this sky still has to put the family’s files beside it.',
    },
    newer: {
      title: 'This family was made with a newer Kinlight than this viewer can read.',
      body: 'Updating the viewer will open it.',
    },
    older: {
      title: 'This family was made with an older Kinlight than this viewer reads.',
      body: 'Building the family again with a current Kinlight will open it.',
    },
    foreign: {
      title: 'This does not look like a Kinlight family.',
      body: 'The files here are not a family this viewer can read.',
    },
    unreadable: {
      title: 'Part of this family could not be read.',
      body: 'Whoever looks after this sky may want to build it again.',
    },
    network: {
      title: 'The sky could not be reached.',
      body: 'Check the connection and try again.',
      retry: true,
    },
  };

  let message = $derived(failure ? MESSAGES[failure.kind] : null);
</script>

<main class="status" aria-busy={failure ? 'false' : 'true'}>
  {#if message && failure}
    <h1>{message.title}</h1>
    <p>{message.body}</p>
    {#if failure.kind === 'unreadable'}
      <p class="detail">{failure.detail}</p>
    {/if}
    {#if message.retry}
      <button type="button" onclick={retry}>Try again</button>
    {/if}
  {:else}
    <p class="loading" role="status">Gathering the family<span aria-hidden="true">…</span></p>
  {/if}
</main>

<style>
  .status {
    position: fixed;
    inset: 0;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    padding: calc(24px + var(--safe-top)) 28px calc(24px + var(--safe-bottom));
    text-align: center;
    background: radial-gradient(ellipse at 50% 120%, rgba(120, 140, 220, 0.12), transparent 60%), var(--ground);
  }
  h1 {
    margin: 0;
    max-width: 30ch;
    font-weight: 400;
    font-size: 25px;
    line-height: 1.3;
  }
  p {
    margin: 12px 0 0;
    max-width: 40ch;
    color: var(--dim);
    font-style: italic;
    font-size: 16px;
    line-height: 1.5;
  }
  .detail {
    font-family: var(--sans);
    font-style: normal;
    font-size: 12px;
    color: var(--faint);
    word-break: break-word;
  }
  .loading {
    letter-spacing: 0.08em;
  }
  button {
    margin-top: 22px;
    padding: 8px 18px;
    border: 1px solid var(--rule);
    border-radius: 999px;
    background: rgba(8, 10, 18, 0.6);
    font-family: var(--sans);
    font-size: 13px;
    letter-spacing: 0.06em;
  }
  button:hover {
    border-color: var(--gold);
    color: var(--gold);
  }
</style>
