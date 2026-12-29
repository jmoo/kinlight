import { render } from 'svelte/server';
import { expect, it, vi } from 'vitest';
import App from '../src/ui/App.svelte';

/** Fails as the page is first drawn, and is itself once it has a failure to tell of. */
vi.mock('../src/ui/Status.svelte', async (original) => {
  const { default: Status } = await original<{ default: (...args: unknown[]) => void }>();
  return {
    default: (renderer: unknown, props: { failure: unknown }) => {
      if (!props.failure) throw new Error('no such star');
      Status(renderer, props);
    },
  };
});

it('a page that fails while it is drawn says that part of the family could not be read, and why', () => {
  const { body } = render(App, { transformError: (error) => error });
  expect(body).toContain('Part of this family could not be read.');
  expect(body).toContain('no such star');
});
