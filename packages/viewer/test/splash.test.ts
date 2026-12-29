import type { SiteConfig } from '@kinlight/schema';
import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import { quickStartUrl } from '../src/core/paths.js';
import { DEMO_WORDS } from '../src/core/words.js';
import { buildModel } from '../src/ui/model.js';
import Splash from '../src/ui/Splash.svelte';
import { build } from './tiny.js';

const DOCS = 'https://docs.example/book/';
const REPO = 'https://code.example/kinlight';

/** The welcome of an invented family with its own title, words and link, as HTML. */
function welcome(site: SiteConfig): string {
  const data = build({ ellen: ['f'] }, []);
  const family = {
    title: 'The Marshes',
    description: ['Boatbuilders of Saltquay.'],
    links: [{ label: 'The Saltquay museum', url: 'https://museum.example/' }],
    start: ['ellen'],
  };
  const model = buildModel({
    site,
    manifest: { kinlight: 'bundle', version: 3, generated: '2026-01-01T00:00:00Z', generator: 'test', data: 'data.json', family, counts: { people: 1, media: 0 } },
    data,
    manifestUrl: 'https://sky.example/bundle/manifest.json',
  });
  const nothing = () => {};
  return render(Splash, { props: { model, site, current: 0, onclose: nothing, onpick: nothing, ontravel: nothing } }).body;
}

/** The opening tag of every link in `html` that leads to `href`. */
const linksTo = (html: string, href: string) => (html.match(/<a [^>]*>/g) ?? []).filter((tag) => tag.includes(`href="${href}"`));

describe('the welcome on the public example site', () => {
  const html = welcome({ demo: true, docs: DOCS, repo: REPO });

  it('says what Kinlight is, and still welcomes the visitor to the family', () => {
    for (const words of [DEMO_WORDS.about, DEMO_WORDS.example, DEMO_WORDS.begin, 'The Marshes', 'Boatbuilders of Saltquay.']) {
      expect(html).toContain(words);
    }
  });

  it.each([DOCS, REPO, 'https://docs.example/book/guide/quick-start.html'])('links %s once, without handing over the page', (href) => {
    const links = linksTo(html, href);
    expect(links).toHaveLength(1);
    expect(links[0]).toContain('rel="noopener noreferrer"');
  });

  it('leaves out the links it has no address for', () => {
    const bare = welcome({ demo: true });
    for (const words of [DEMO_WORDS.guide, DEMO_WORDS.source, DEMO_WORDS.own]) expect(bare).not.toContain(words);
  });
});

describe('the welcome on a family’s own site', () => {
  it.each([{}, { docs: DOCS, repo: REPO }])('is the family’s words and links alone, with kinlight.json %j', (site) => {
    const html = welcome(site);
    expect(html).toContain('The Marshes');
    expect(html).toContain('Boatbuilders of Saltquay.');
    expect(html.match(/<a /g)).toHaveLength(1);
    expect(linksTo(html, 'https://museum.example/')).toHaveLength(1);
    expect(html).not.toContain('Kinlight');
    expect(html).not.toContain(DEMO_WORDS.begin);
  });
});

describe('the address of the quick start', () => {
  it.each(['https://docs.example/book', 'https://docs.example/book/'])('is under the guide at %s', (docs) => {
    expect(quickStartUrl(docs)).toBe('https://docs.example/book/guide/quick-start.html');
  });
});
