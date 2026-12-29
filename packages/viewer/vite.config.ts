import { createReadStream, statSync } from 'node:fs';
import { extname, join, resolve, sep } from 'node:path';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

const TYPES: Record<string, string> = {
  '.json': 'application/json',
  '.webp': 'image/webp',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
};

/**
 * In development, `KINLIGHT_BUNDLE=/path/to/bundle` serves that folder at `bundle/` in place of the fixture.
 * `KINLIGHT_BUNDLE=dev/single/bundle` is a sky without constellations.
 */
function devBundle(dir: string | undefined): Plugin {
  return {
    name: 'kinlight-dev-bundle',
    apply: 'serve',
    configureServer(server) {
      if (!dir) return;
      const root = resolve(dir);
      server.middlewares.use('/bundle/', (req, res, next) => {
        const path = decodeURIComponent((req.url ?? '/').split('?')[0]!);
        const file = join(root, path);
        if (!file.startsWith(root + sep)) return next();
        try {
          if (!statSync(file).isFile()) return next();
        } catch {
          res.statusCode = 404;
          return res.end();
        }
        res.setHeader('Content-Type', TYPES[extname(file)] ?? 'application/octet-stream');
        res.setHeader('Cache-Control', 'no-store');
        createReadStream(file).pipe(res);
      });
    },
  };
}

/**
 * The built page allows nothing from any origin but its own. Added at build time only: the
 * development server injects inline styles.
 */
const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self' blob: data:",
  "connect-src 'self'",
  "font-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'none'",
].join('; ');

function contentSecurityPolicy(): Plugin {
  return {
    name: 'kinlight-csp',
    apply: 'build',
    transformIndexHtml: () => [{ tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: CSP }, injectTo: 'head-prepend' }],
  };
}

/** `--mode print` builds the print page into `dist/print`, apart from the viewer, so a site can leave it out. */
export default defineConfig(({ command, mode }) => ({
  base: './',
  publicDir: command === 'serve' ? 'dev/public' : false,
  plugins: [svelte(), devBundle(process.env.KINLIGHT_BUNDLE), contentSecurityPolicy()],
  build: {
    target: 'es2022',
    assetsInlineLimit: 0,
    ...(mode === 'print' && { outDir: 'dist/print', rollupOptions: { input: 'print.html' } }),
  },
  test: { include: ['test/**/*.test.ts'] },
}));
