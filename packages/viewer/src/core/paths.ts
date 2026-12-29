/**
 * The absolute URL of a bundle path, or null for anything that is not a plain relative
 * path inside the bundle: absolute paths, schemes, `..`, backslashes.
 */
export function bundleUrl(manifestUrl: string, path: string): string | null {
  if (!path || path.startsWith('/') || path.includes('\\') || /^[a-z][a-z0-9+.-]*:/i.test(path)) return null;
  if (path.split('/').some((part) => part === '..' || part === '.' || part === '')) return null;
  if (!/^[A-Za-z0-9._\-/]+$/.test(path)) return null;
  const base = new URL('.', manifestUrl);
  const url = new URL(path, base);
  if (url.origin !== base.origin || !url.pathname.startsWith(base.pathname)) return null;
  return url.href;
}

/** The quick start of the guide whose front page is at `docs`, an absolute address with or without its last slash. */
export function quickStartUrl(docs: string): string {
  const front = new URL(docs);
  if (!front.pathname.endsWith('/')) front.pathname += '/';
  return new URL('guide/quick-start.html', front).href;
}
