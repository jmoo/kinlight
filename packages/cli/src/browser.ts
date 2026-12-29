import { spawn, type ChildProcess } from 'node:child_process';
import { access, constants, mkdtemp, rm, stat } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import { delimiter, join, resolve } from 'node:path';
import type { Readable, Writable } from 'node:stream';
import { writeAtomically } from './compile/media.js';

/** One page to print. */
export interface PrintJob {
  url: string;
  /** The paper, in inches. */
  width: number;
  height: number;
  /** Where the files go. */
  pdf: string;
  png: string;
}

/** The browsers on this computer, for `print`. */
export interface Browsers {
  /**
   * A Chromium-family browser: `named` when given and present, else the first found. Null when there is none.
   * A name without a slash is looked for on `PATH` only: the current folder may be a family's, sent by someone else.
   */
  find(named: string | undefined, env: NodeJS.ProcessEnv, cwd: string): Promise<string | null>;
  /** Prints each job in order. Throws `BrowserError` at the first that fails. */
  print(browser: string, jobs: readonly PrintJob[]): Promise<void>;
  /** Shows an address in the default browser. */
  open(url: string): void;
}

export class BrowserError extends Error {}

const MAC = ['Google Chrome', 'Chromium', 'Microsoft Edge', 'Brave Browser', 'Vivaldi'];
const LINUX = ['google-chrome-stable', 'google-chrome', 'chromium', 'chromium-browser', 'microsoft-edge-stable', 'microsoft-edge', 'brave-browser', 'brave'];
const WINDOWS = ['Google\\Chrome\\Application\\chrome.exe', 'Microsoft\\Edge\\Application\\msedge.exe', 'Chromium\\Application\\chrome.exe', 'BraveSoftware\\Brave-Browser\\Application\\brave.exe'];

/** Where a Chromium-family browser usually is, best first. */
export function usualPlaces(platform: NodeJS.Platform, env: NodeJS.ProcessEnv, home: string): string[] {
  if (platform === 'darwin') return ['/Applications', join(home, 'Applications')].flatMap((dir) => MAC.map((app) => join(dir, `${app}.app`, 'Contents', 'MacOS', app)));
  if (platform === 'win32') {
    const roots = [env.PROGRAMFILES, env['PROGRAMFILES(X86)'], env.LOCALAPPDATA].filter((dir): dir is string => Boolean(dir));
    return WINDOWS.flatMap((app) => roots.map((root) => join(root, app)));
  }
  return LINUX.flatMap((name) => onPath(name, env));
}

const onPath = (name: string, env: NodeJS.ProcessEnv) => (env.PATH ?? '').split(delimiter).filter(Boolean).map((dir) => join(dir, name));

async function firstRunnable(paths: string[]): Promise<string | null> {
  for (const path of paths) {
    const runnable = await access(path, constants.X_OK).then(() => stat(path)).then((s) => s.isFile(), () => false);
    if (runnable) return path;
  }
  return null;
}

/** Frames of the DevTools protocol over a pipe: JSON, each ended by a zero byte. */
class Connection {
  private next = 1;
  private readonly waiting = new Map<number, { done: (result: any) => void; fail: (error: Error) => void }>();
  private closed: Error | null = null;
  private chunks: Buffer[] = [];

  constructor(
    private readonly to: Writable,
    from: Readable,
  ) {
    from.on('data', (chunk: Buffer) => this.receive(chunk));
    to.on('error', () => {});
    from.on('error', () => {});
  }

  /** Fails every call under way and to come. */
  close(error: Error): void {
    this.closed ??= error;
    for (const { fail } of this.waiting.values()) fail(this.closed);
    this.waiting.clear();
  }

  send(method: string, params: object = {}, sessionId?: string): Promise<any> {
    if (this.closed) return Promise.reject(this.closed);
    const id = this.next++;
    return new Promise((done, fail) => {
      this.waiting.set(id, { done, fail });
      this.to.write(`${JSON.stringify({ id, method, params, sessionId })}\0`);
    });
  }

  private receive(chunk: Buffer): void {
    let start = 0;
    for (let end = chunk.indexOf(0); end >= 0; end = chunk.indexOf(0, start)) {
      const text = Buffer.concat([...this.chunks, chunk.subarray(start, end)]).toString('utf8');
      this.chunks = [];
      start = end + 1;
      const message = JSON.parse(text) as { id?: number; result?: unknown; error?: { message: string } };
      const call = message.id === undefined ? undefined : this.waiting.get(message.id);
      if (!call) continue;
      this.waiting.delete(message.id!);
      if (message.error) call.fail(new BrowserError(`the browser said: ${message.error.message}`));
      else call.done(message.result);
    }
    if (start < chunk.length) this.chunks.push(chunk.subarray(start));
  }
}

const PER_INCH = 96;
const PROOF_PER_INCH = 300;
/** Milliseconds a page may take to draw its card, and any one step of the browser may take. */
const PATIENCE = 60_000;

function within<T>(work: Promise<T>, what: string): Promise<T> {
  let timer: NodeJS.Timeout;
  const late = new Promise<never>((_, fail) => {
    timer = setTimeout(() => fail(new BrowserError(`the browser took too long to ${what}`)), PATIENCE);
  });
  return Promise.race([work, late]).finally(() => clearTimeout(timer));
}

const STATE = `({ card: document.documentElement.dataset.card, why: document.querySelector('[role=alert]')?.textContent })`;

async function printOne(page: (method: string, params?: object) => Promise<any>, job: PrintJob): Promise<void> {
  const width = job.width * PER_INCH;
  const height = job.height * PER_INCH;
  await page('Emulation.setDeviceMetricsOverride', { width: Math.ceil(width), height: Math.ceil(height), deviceScaleFactor: PROOF_PER_INCH / PER_INCH, mobile: false });
  const { errorText } = await page('Page.navigate', { url: job.url });
  if (errorText) throw new BrowserError(`the browser could not open the card: ${errorText}`);
  const end = Date.now() + PATIENCE;
  for (;;) {
    const { result } = await page('Runtime.evaluate', { expression: STATE, returnByValue: true });
    if (result.value?.card === 'ready') break;
    if (result.value?.card === 'failed') throw new BrowserError(result.value.why);
    if (Date.now() > end) throw new BrowserError('the card took too long to draw');
    await new Promise((r) => setTimeout(r, 50));
  }
  const whole = (length: number) => (Math.floor((length * PROOF_PER_INCH) / PER_INCH) * PER_INCH) / PROOF_PER_INCH;
  const proof = await page('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, clip: { x: 0, y: 0, width: whole(width), height: whole(height), scale: 1 } });
  await writeAtomically(job.png, Buffer.from(proof.data, 'base64'));
  const pdf = await page('Page.printToPDF', { printBackground: true, preferCSSPageSize: true });
  await writeAtomically(job.pdf, Buffer.from(pdf.data, 'base64'));
}

async function stopBrowser(child: ChildProcess, exited: Promise<void>, connection: Connection): Promise<void> {
  connection.send('Browser.close').catch(() => {});
  const timer = setTimeout(() => child.kill('SIGKILL'), 5_000);
  await exited;
  clearTimeout(timer);
}

async function printAll(browser: string, jobs: readonly PrintJob[]): Promise<void> {
  const profile = await mkdtemp(join(tmpdir(), 'kinlight-browser-'));
  try {
    const child = spawn(
      browser,
      [
        '--headless=new',
        '--remote-debugging-pipe',
        `--user-data-dir=${profile}`,
        '--no-first-run',
        '--no-default-browser-check',
        '--disable-background-networking',
        '--disable-component-update',
        '--disable-extensions',
        '--disable-sync',
        '--hide-scrollbars',
        '--password-store=basic',
        '--use-mock-keychain',
        'about:blank',
      ],
      { stdio: ['ignore', 'ignore', 'pipe', 'pipe', 'pipe'] },
    );
    const connection = new Connection(child.stdio[3] as Writable, child.stdio[4] as Readable);
    let said = '';
    child.stderr!.on('data', (chunk: Buffer) => (said = (said + chunk.toString('utf8')).slice(-600)));
    const exited = new Promise<void>((done) => {
      child.once('error', (error) => {
        connection.close(new BrowserError(`${browser} could not be started: ${error.message}`));
        done();
      });
      child.once('exit', () => {
        connection.close(new BrowserError(`${browser} stopped before the cards were printed.${said ? `\n${said.trim()}` : ''}`));
        done();
      });
    });
    try {
      const { targetId } = await within(connection.send('Target.createTarget', { url: 'about:blank' }), 'start');
      const { sessionId } = await within(connection.send('Target.attachToTarget', { targetId, flatten: true }), 'start');
      const page = (method: string, params?: object) => within(connection.send(method, params, sessionId), 'print a card');
      for (const job of jobs) await printOne(page, job);
    } finally {
      await stopBrowser(child, exited, connection);
    }
  } finally {
    await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
}

export const installedBrowsers: Browsers = {
  find(named, env, cwd) {
    if (named === undefined) return firstRunnable(usualPlaces(process.platform, env, homedir()));
    return firstRunnable(/[\\/]/.test(named) ? [resolve(cwd, named)] : onPath(named, env));
  },
  print: printAll,
  open(url) {
    const command = process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'cmd' : 'xdg-open';
    const args = process.platform === 'win32' ? ['/c', 'start', '', url.replaceAll('&', '^&')] : [url];
    spawn(command, args, { stdio: 'ignore', detached: true }).on('error', () => {}).unref();
  },
};
