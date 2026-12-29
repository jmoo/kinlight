import { BundleDataReader } from '@kinlight/schema';
import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import { bundleUrl } from '../src/core/paths.js';
import type { Model } from '../src/ui/model.js';
import Papers from '../src/ui/Papers.svelte';

const model = { url: (path?: string) => (path ? bundleUrl('https://sky.test/bundle/manifest.json', path) : null) } as Model;

/** The panel's pictures as shown from a bundle whose only person has `media`. */
function shown(media: object[]): string {
  const data = BundleDataReader.parse({ people: [{ id: 'ann', name: 'Ann', light: 1, media }], ties: [], places: {}, tags: {} });
  return render(Papers, { props: { model, media: data.people[0]!.media ?? [] } }).body;
}

describe('pictures and papers', () => {
  it('opens a picture full size', () => {
    expect(shown([{ title: 'Ann', src: 'media/a.webp', thumb: 'media/a.t.webp', w: 9, h: 9 }])).toContain('href="https://sky.test/bundle/media/a.webp"');
  });

  it('never links to a file a browser would run as a page', () => {
    for (const src of ['evil.html', 'evil.svg', 'evil.webp.html', 'evil.xhtml', 'evil', 'evil.xml', 'evil.pdf']) {
      const alone = shown([{ title: 'Deed', src, w: 9, h: 9 }]);
      expect(alone, src).toContain('Deed');
      expect(alone, src).not.toContain('evil');
      const behind = shown([{ title: 'Deed', src, thumb: 'media/a.t.webp', w: 9, h: 9 }]);
      expect(behind, src).toContain('href="https://sky.test/bundle/media/a.t.webp"');
      expect(behind, src).not.toContain('evil');
    }
  });
});
