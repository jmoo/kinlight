import { watch, type FSWatcher } from 'node:fs';
import { mkdtemp, readFile, realpath, rm, stat } from 'node:fs/promises';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { BlockList, isIP, isIPv6, type AddressInfo } from 'node:net';
import { hostname, tmpdir } from 'node:os';
import { extname, join, relative, resolve, sep } from 'node:path';
import { SITE_CONFIG_FILE, type SiteConfig } from '@kinlight/schema';
import { installedBrowsers } from '../browser.js';
import { oneLine } from '../compile/diagnostics.js';
import { findInside, inside, refuseLinks } from '../compile/paths.js';
import { exampleMissing, locateExample, locateViewer, viewerMissing } from '../locate.js';
import { CommandError, UsageError, compileTo, defaultOut, parse, type Io } from './common.js';
import { siteConfig } from './site.js';

export const SERVE_HELP = `Usage: kinlight serve [dir] [--port 4747] [--host 127.0.0.1] [--open]

Build the family, show it in the viewer, and rebuild and reload the page
whenever a file in the folder changes. With no dir, shows the built-in example.
Problems are printed here; the page keeps showing the last good build since
this command started, and nothing of the family before there is one.

Options:
  --port <n>       port to listen on (default 4747; 0 picks a free one)
  --host <name>    address to listen on (default 127.0.0.1, this computer only)
  --open           open the page in the default browser
  --viewer <dir>   use this built viewer instead of the bundled one

Examples:
  kinlight serve
  kinlight serve my-family --open
  kinlight serve my-family --host 0.0.0.0 --port 8080`;

export const RELOAD_PATH = '/__kinlight/reload';
export const RELOAD_SCRIPT_PATH = '/__kinlight/reload.js';
// A file, not an inline script: the viewer's Content-Security-Policy allows scripts only from its own origin.
const RELOAD_SCRIPT = `<script src=${JSON.stringify(RELOAD_SCRIPT_PATH)}></script>`;
const RELOAD_SOURCE = `new EventSource(${JSON.stringify(RELOAD_PATH)}).onmessage=()=>location.reload()`;

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.txt': 'text/plain; charset=utf-8',
  '.map': 'application/json',
  '.wasm': 'application/wasm',
};

export interface ServeOptions {
  dir: string;
  out: string;
  viewer: string;
  host: string;
  port: number;
  config: SiteConfig | null;
  watch: boolean;
}

export interface Served {
  url: string;
  close(): Promise<void>;
  /** Resolves once the rebuild for the latest change has finished. */
  settled(): Promise<void>;
}

export function injectReload(html: string): string {
  const at = html.search(/<\/body>/i);
  return at < 0 ? html + RELOAD_SCRIPT : html.slice(0, at) + RELOAD_SCRIPT + html.slice(at);
}

function within(base: string, urlPath: string): string | null {
  let decoded: string;
  try {
    decoded = decodeURIComponent(urlPath);
  } catch {
    return null;
  }
  if (decoded.includes('\0') || decoded.split('/').includes('..')) return null;
  const target = resolve(base, `.${decoded}`);
  const rel = relative(base, target);
  return rel.startsWith(`..${sep}`) || rel === '..' ? null : target;
}

async function sendFile(res: ServerResponse, path: string | null, head: boolean, transform?: (text: string) => string): Promise<boolean> {
  if (!path) return false;
  try {
    let target = path;
    if ((await stat(target)).isDirectory()) target = join(target, 'index.html');
    let body: Buffer | string = await readFile(target);
    const type = TYPES[extname(target).toLowerCase()] ?? 'application/octet-stream';
    if (transform && type.startsWith('text/html')) body = transform(body.toString('utf8'));
    res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
    res.end(head ? undefined : body);
    return true;
  } catch {
    return false;
  }
}

/** What a server shows: a built viewer, with a bundle at `bundle/` and settings at `kinlight.json`. */
export interface Folders {
  viewer: string;
  /** A real path. Null until this run has built one: a bundle already in a family folder may have come with it. */
  bundle: string | null;
  config: SiteConfig | null;
  /** Whether to serve the print page, which shows whatever title and address its link gives it. */
  print: boolean;
}

async function viewerFile({ viewer, print }: Folders, urlPath: string): Promise<string | null> {
  const path = within(viewer, urlPath);
  if (!path || print) return path;
  const [real, page] = await Promise.all([path, join(viewer, 'print')].map((at) => realpath(at).catch(() => null)));
  return real && page && (real === page || inside(page, real)) ? null : path;
}

async function bundleFile(bundle: string | null, urlPath: string): Promise<string | null> {
  const path = bundle && within(bundle, urlPath);
  if (!path) return null;
  const found = await findInside(bundle, path);
  return found.ok ? found.path : null;
}

export async function sendFolders(req: IncomingMessage, res: ServerResponse, folders: Folders, page?: (html: string) => string): Promise<void> {
  const head = req.method === 'HEAD';
  if (req.method !== 'GET' && !head) {
    res.writeHead(405, { Allow: 'GET, HEAD' }).end();
    return;
  }
  const path = new URL(req.url ?? '/', 'http://localhost').pathname;
  if (path === `/${SITE_CONFIG_FILE}` && folders.config) {
    res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    res.end(head ? undefined : JSON.stringify(folders.config));
    return;
  }
  const served = path.startsWith('/bundle/')
    ? await sendFile(res, await bundleFile(folders.bundle, path.slice('/bundle'.length)), head)
    : await sendFile(res, await viewerFile(folders, path), head, page);
  if (!served) res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end(head ? undefined : 'Not found\n');
}

const ANY_ADDRESS = ['0.0.0.0', '::'];

const LOOPBACK = new BlockList();
LOOPBACK.addSubnet('127.0.0.0', 8);
LOOPBACK.addAddress('::1', 'ipv6');

/**
 * This computer's name in full, its first part, and the `.local` name other devices find it by.
 * Hazard: a full name is safe to answer to only because whoever set it, the owner or the network this
 * computer is on, also decides where it points. Never add the domain, or another name under it.
 */
function ownNames(machine: string): string[] {
  const name = machine.toLowerCase();
  const first = name.split('.')[0]!;
  return [name, first, `${first}.local`];
}

/**
 * Whether a request's `Host` names this server, listening on `address` as it was told to with `host`.
 * Any website can point its own name at this computer and then read what is served under that name,
 * so names that are not ours get nothing. An address in numbers cannot be pointed elsewhere, so every
 * one is taken when listening on all of them. The port is not compared: a forwarded one differs.
 * `machine` is this computer's name.
 */
export function namesServer(header: string | undefined, host: string, address: string, machine = hostname()): boolean {
  const written = /^(?:\[([0-9a-f:.]+)\]|([^:[\]@/\s]+?)\.?)(?::\d*)?$/.exec((header ?? '').toLowerCase());
  if (!written) return false;
  const name = (written[1] ?? written[2])!;
  if (written[1] !== undefined && !isIPv6(name)) return false;
  if (name === 'localhost' || name.endsWith('.localhost') || name === host.toLowerCase().replace(/\.$/, '') || name === address) return true;
  const ip = isIP(name);
  if (ip !== 0 && LOOPBACK.check(name, ip === 6 ? 'ipv6' : 'ipv4')) return true;
  return ANY_ADDRESS.includes(address) && (ip !== 0 || ownNames(machine).includes(name));
}

/** Serves `handle` on a port (0: a free one) until closed, to requests that name this server. */
export async function listen(
  handle: (req: IncomingMessage, res: ServerResponse) => Promise<void>,
  port: number,
  host: string,
): Promise<{ url: string; close(): Promise<void> }> {
  const server = createServer((req, res) => {
    if (!namesServer(req.headers.host, host, (server.address() as AddressInfo).address)) {
      res.writeHead(421, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Kinlight does not serve this address. Open the one it printed when it started.\n');
      return;
    }
    handle(req, res).catch(() => {
      if (!res.headersSent) res.writeHead(500);
      res.end();
    });
  });
  await new Promise<void>((resolveListen, reject) => {
    server.once('error', (error: NodeJS.ErrnoException) => {
      reject(
        error.code === 'EADDRINUSE'
          ? new CommandError(`Port ${port} is already in use. Another kinlight may be running; stop it, or choose another with --port.`)
          : error,
      );
    });
    server.listen(port, host, () => resolveListen());
  });
  const address = server.address() as AddressInfo;
  const shownHost = address.family === 'IPv6' ? `[${address.address}]` : address.address;
  return {
    url: `http://${ANY_ADDRESS.includes(address.address) ? 'localhost' : shownHost}:${address.port}/`,
    close: async () => {
      server.closeAllConnections();
      await new Promise<void>((r) => server.close(() => r()));
    },
  };
}

/** Resolves when the person at the terminal stops the command. */
export function untilStopped(): Promise<void> {
  return new Promise((resolveStop) => {
    process.once('SIGINT', () => resolveStop());
    process.once('SIGTERM', () => resolveStop());
  });
}

export async function startServer(options: ServeOptions, io: Io): Promise<Served> {
  const clients = new Set<ServerResponse>();
  let building: Promise<void> = Promise.resolve();
  let pending = false;
  const folders: Folders = { viewer: options.viewer, bundle: null, config: options.config, print: false };

  const rebuild = async (announce: boolean) => {
    const bundle = await compileTo(io, options.dir, options.out, { quietWhenClean: true }).catch((error: Error) => {
      io.err(oneLine(error.message));
      return null;
    });
    if (bundle) folders.bundle = await realpath(options.out);
    if (bundle && announce) {
      io.out(`Rebuilt at ${new Date().toLocaleTimeString()}.`);
      for (const client of clients) client.write('data: reload\n\n');
    }
  };
  await refuseLinks(options.dir, options.out);
  await rebuild(false);
  if (!folders.bundle) io.err('Nothing of the family is shown until it builds.');

  const handle = async (req: IncomingMessage, res: ServerResponse) => {
    const path = new URL(req.url ?? '/', 'http://localhost').pathname;
    if (req.method === 'GET' && path === RELOAD_PATH) {
      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive' });
      res.write(': connected\n\n');
      clients.add(res);
      req.on('close', () => clients.delete(res));
      return;
    }
    if (req.method === 'GET' && path === RELOAD_SCRIPT_PATH) {
      res.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(RELOAD_SOURCE);
      return;
    }
    await sendFolders(req, res, folders, injectReload);
  };
  const server = await listen(handle, options.port, options.host);

  let watcher: FSWatcher | null = null;
  let timer: NodeJS.Timeout | null = null;
  if (options.watch) {
    watcher = watch(options.dir, { recursive: true }, (_event, name) => {
      const file = String(name ?? '');
      if (/^(\.kinlight|\.git|node_modules)([\\/]|$)/.test(file) || /(^|[\\/])\.DS_Store$/.test(file)) return;
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        timer = null;
        if (pending) return;
        pending = true;
        building = building.then(async () => {
          pending = false;
          await rebuild(true);
        });
      }, 150);
    });
  }

  return {
    url: server.url,
    settled: async () => {
      while (timer || pending) await new Promise((r) => setTimeout(r, 50));
      await building;
    },
    close: async () => {
      watcher?.close();
      if (timer) clearTimeout(timer);
      await building;
      for (const client of clients) client.end();
      await server.close();
    },
  };
}

export async function serve(args: string[], io: Io, stop?: Promise<void>): Promise<number> {
  const { values, positionals } = parse(args, {
    port: { type: 'string', short: 'p' },
    host: { type: 'string' },
    open: { type: 'boolean' },
    viewer: { type: 'string' },
  });
  if (values.help) {
    io.out(SERVE_HELP);
    return 0;
  }
  const port = Number(values.port ?? 4747);
  if (!Number.isInteger(port) || port < 0 || port > 65535) throw new UsageError('--port must be a number from 0 to 65535');

  const viewer = locateViewer(values.viewer, io.env, io.cwd);
  if (!viewer.dir) throw new CommandError(viewerMissing(viewer));

  let dir: string;
  let out: string;
  let config = siteConfig({});
  let scratch: string | null = null;
  if (positionals[0]) {
    dir = resolve(io.cwd, positionals[0]);
    if (!(await stat(dir).then((s) => s.isDirectory(), () => false))) throw new CommandError(`${dir} is not a folder.`);
    out = defaultOut(dir);
  } else {
    const example = locateExample(io.env, io.cwd);
    if (!example.dir) throw new CommandError(exampleMissing(example));
    dir = example.dir;
    scratch = await mkdtemp(join(tmpdir(), 'kinlight-serve-'));
    out = join(scratch, 'bundle');
    config = siteConfig({ demo: true });
    io.out(`No family folder given, so showing the example family from ${dir}.`);
  }

  const served = await startServer({ dir, out, viewer: viewer.dir, host: values.host ?? '127.0.0.1', port, config, watch: true }, io);
  io.out(`Serving ${dir} at ${served.url}`);
  io.out('Watching for changes. Press Ctrl+C to stop.');
  if (values.open) (io.browsers ?? installedBrowsers).open(served.url);

  await (stop ?? untilStopped());
  await served.close();
  if (scratch) await rm(scratch, { recursive: true, force: true });
  return 0;
}
