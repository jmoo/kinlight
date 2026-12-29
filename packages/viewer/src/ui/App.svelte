<script lang="ts">
  import { onMount } from 'svelte';
  import { type Arrival, arrival } from '../core/arrival.js';
  import type { Failure } from '../core/load.js';
  import Chooser from './Chooser.svelte';
  import MadeWith from './MadeWith.svelte';
  import { buildModel, type Model } from './model.js';
  import Status from './Status.svelte';
  import { recallChoice, rememberChoice, rememberSeen } from './storage.js';
  import Viewer from './Viewer.svelte';

  let model = $state.raw<Model | null>(null);
  let failure = $state.raw<Failure | null>(null);
  let repo = $state<string | undefined>(undefined);
  let opening = $state.raw<Arrival | null>(null);
  /** The opening constellation was chosen in the chooser, which showed its introduction. */
  let welcomed = $state(false);

  async function start(): Promise<void> {
    failure = null;
    model = null;
    opening = null;
    welcomed = false;
    const core = await import('../core/load.js').catch(() => null);
    if (!core) {
      failure = { kind: 'network' };
      return;
    }
    const { load, loadSite, LoadError } = core;
    const env = { href: location.href, fetch: (input: RequestInfo | URL, init?: RequestInit) => fetch(input, init) };
    try {
      const loaded = await load(env);
      repo = loaded.site.repo;
      document.title = loaded.manifest.family.title;
      await new Promise((resolve) => setTimeout(resolve, 0));
      const built = buildModel(loaded);
      opening = arrive(built);
      model = built;
    } catch (error) {
      failure = error instanceof LoadError ? error.failure : { kind: 'unreadable', detail: String(error) };
      repo = (await loadSite(env)).repo;
    }
  }

  /** Decides where the visit opens from the address and what this device remembers, recording a first landing as the choice. */
  function arrive(m: Model): Arrival {
    const params = new URL(location.href).searchParams;
    const title = m.loaded.manifest.family.title;
    const decided = arrival({
      c: params.get('c'),
      p: params.get('p'),
      constellations: m.constellations,
      remembered: recallChoice(title),
      systemOfPerson: (id) => (m.family.has(id) ? m.systemOf(id) : null),
    });
    if (decided.kind === 'open' && decided.record) rememberChoice(title, m.constellations[decided.system]!.id);
    return decided;
  }

  function choose(m: Model, index: number): void {
    const { title } = m.loaded.manifest.family;
    const { id } = m.constellations[index]!;
    rememberChoice(title, id);
    rememberSeen(title, m.loaded.manifest.generated, id);
    welcomed = true;
    opening = { kind: 'open', system: index, record: false };
  }

  onMount(() => {
    void start();
  });
</script>

<svelte:boundary onerror={(error) => console.error(error)}>
  {#if model && opening?.kind === 'choose'}
    {@const m = model}
    <Chooser model={m} onchoose={(index) => choose(m, index)} />
  {:else if model && opening?.kind === 'open'}
    <Viewer {model} system={opening.system} {welcomed} />
  {:else}
    <Status {failure} retry={start} />
  {/if}
  {#snippet failed(error)}
    <Status failure={{ kind: 'unreadable', detail: String(error) }} retry={start} />
  {/snippet}
</svelte:boundary>
<MadeWith {repo} />
