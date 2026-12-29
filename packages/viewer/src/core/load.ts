import {
  BUNDLE_FORMAT_VERSION,
  type BundleData,
  BundleDataReader,
  type BundleManifest,
  BundleManifestReader,
  isBundleManifest,
  SITE_CONFIG_FILE,
  type SiteConfig,
  SiteConfigReader,
} from '@kinlight/schema';
import { bundleUrl } from './paths.js';

export { bundleUrl };

export type Failure =
  /** There is no bundle where the viewer looked. */
  | { kind: 'missing' }
  /** The bundle is a newer version than this viewer reads. */
  | { kind: 'newer' }
  | { kind: 'older' }
  | { kind: 'foreign' }
  | { kind: 'unreadable'; detail: string }
  | { kind: 'network' };

export class LoadError extends Error {
  constructor(readonly failure: Failure) {
    super(failure.kind);
  }
}

export interface Loaded {
  site: SiteConfig;
  manifest: BundleManifest;
  data: BundleData;
  /** Absolute URL of `manifest.json`; bundle paths resolve against it. */
  manifestUrl: string;
}

export interface Environment {
  /** The page's address. */
  href: string;
  fetch: typeof fetch;
}

const withSlash = (path: string) => (path.endsWith('/') ? path : path + '/');

async function getJson(env: Environment, url: string, init: RequestInit = {}): Promise<{ status: number; body: unknown }> {
  let response: Response;
  try {
    response = await env.fetch(url, { credentials: 'same-origin', ...init });
  } catch {
    throw new LoadError({ kind: 'network' });
  }
  if (!response.ok) return { status: response.status, body: undefined };
  try {
    return { status: response.status, body: await response.json() };
  } catch {
    throw new LoadError({ kind: 'unreadable', detail: `${new URL(url).pathname} is not JSON` });
  }
}

function describeIssue(error: { issues: { path: PropertyKey[]; message: string }[] }): string {
  const issue = error.issues[0];
  if (!issue) return 'invalid';
  return issue.path.length ? `${issue.path.map(String).join('.')}: ${issue.message}` : issue.message;
}

/** `kinlight.json` beside the viewer. Missing or unreadable is the same as empty, and a value that cannot be read is left out. */
export async function loadSite(env: Environment): Promise<SiteConfig> {
  try {
    const { body } = await getJson(env, new URL(SITE_CONFIG_FILE, env.href).href, { cache: 'no-cache' });
    const parsed = SiteConfigReader.safeParse(body);
    return parsed.success ? parsed.data : {};
  } catch {
    return {};
  }
}

/** Where the manifest is: in the site's `bundle` folder, which must be on the page's own origin. */
function locateManifest(env: Environment, site: SiteConfig): string {
  const page = new URL(env.href);
  const base = new URL(withSlash(site.bundle ?? 'bundle/'), page);
  if (base.origin !== page.origin) throw new LoadError({ kind: 'unreadable', detail: 'the bundle must be on this site' });
  return new URL('manifest.json', base).href;
}

/** Everything the viewer needs. What a bundle holds that this viewer does not know is left out rather than refused. */
export async function load(env: Environment): Promise<Loaded> {
  const site = await loadSite(env);
  const manifestUrl = locateManifest(env, site);

  const { status, body } = await getJson(env, manifestUrl, { cache: 'no-cache' });
  if (status === 404) throw new LoadError({ kind: 'missing' });
  if (status !== 200) throw new LoadError({ kind: 'network' });
  if (!isBundleManifest(body)) throw new LoadError({ kind: 'foreign' });
  if (body.version !== BUNDLE_FORMAT_VERSION) throw new LoadError({ kind: body.version > BUNDLE_FORMAT_VERSION ? 'newer' : 'older' });
  const manifest = BundleManifestReader.safeParse(body);
  if (!manifest.success) throw new LoadError({ kind: 'unreadable', detail: `manifest.json ${describeIssue(manifest.error)}` });

  const dataUrl = bundleUrl(manifestUrl, manifest.data.data);
  if (!dataUrl) throw new LoadError({ kind: 'unreadable', detail: 'the data path is not inside the bundle' });
  const fetched = await getJson(env, dataUrl);
  if (fetched.status !== 200) throw new LoadError({ kind: fetched.status === 404 ? 'missing' : 'network' });
  const data = BundleDataReader.safeParse(fetched.body);
  if (!data.success) throw new LoadError({ kind: 'unreadable', detail: `${manifest.data.data} ${describeIssue(data.error)}` });

  const ids = new Set<string>();
  for (const { id } of data.data.people) {
    if (ids.has(id)) throw new LoadError({ kind: 'unreadable', detail: `${manifest.data.data} has two people with the id ${id}` });
    ids.add(id);
  }

  return { site, manifest: manifest.data, data: data.data, manifestUrl };
}
