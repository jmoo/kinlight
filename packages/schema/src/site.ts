import { z } from 'zod';
import { WebUrl } from './common.js';

/** The largest card there is, in inches: its longest side, and the paper left around it for trimming. */
export const CARD_MOST = { side: 24, bleed: 1 } as const;

/** The file a viewer looks for beside its own `index.html`. Every key is optional, and so is the file. */
export const SITE_CONFIG_FILE = 'kinlight.json';

export const SiteConfig = z
  .object({
    /** Where the bundle lives, relative to the viewer. Default `bundle/`. */
    bundle: z.string().optional(),
    /** Show the introduction to Kinlight itself with the family: this site is the public example. */
    demo: z.boolean().optional(),
    docs: WebUrl.optional(),
    repo: WebUrl.optional(),
  });
export type SiteConfig = z.infer<typeof SiteConfig>;

/** The address a card's code opens, or why it cannot be one: not http or https, more than the site's own address, or holding a name or password. */
export type SiteAddress = { ok: true; address: string } | { ok: false; why: 'scheme' | 'query' | 'login' };

/** Reads a site's address, giving its scheme and host in lowercase and its path as written. */
export function readSiteAddress(written: string): SiteAddress {
  let url: URL;
  try {
    url = new URL(written);
  } catch {
    return { ok: false, why: 'scheme' };
  }
  if (!/^https?:$/.test(url.protocol)) return { ok: false, why: 'scheme' };
  if (/[?#]/.test(written)) return { ok: false, why: 'query' };
  if (url.username || url.password) return { ok: false, why: 'login' };
  const path = /^https?:\/\/[^/\\]+((?:\/[\x21-\x7e]*)?)$/i.exec(written)?.[1] ?? url.pathname;
  return { ok: true, address: `${url.protocol}//${url.host}${path}` };
}
