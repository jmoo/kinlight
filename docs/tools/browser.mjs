/** Drives a headless Chrome over the DevTools protocol, with real mouse, touch and key events. */

import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const CHROMES = [
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Chromium.app/Contents/MacOS/Chromium',
  '/usr/bin/google-chrome',
  '/usr/bin/google-chrome-stable',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
  '/run/current-system/sw/bin/google-chrome-stable',
  '/run/current-system/sw/bin/chromium',
];

const FIND_MS = 8000;
const SETTLE_MS = 20000;

export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function chromePath() {
  const named = process.env.CHROME;
  if (named) {
    if (existsSync(named)) return named;
    throw new Error(`CHROME is set to ${named}, and there is no file there.`);
  }
  const found = CHROMES.find((path) => existsSync(path));
  if (found) return found;
  throw new Error(`No Chrome found. Set CHROME to the full path of a Chrome or Chromium program. Looked in:\n  ${CHROMES.join('\n  ')}`);
}

export async function launch(port) {
  const program = chromePath();
  const profile = await mkdtemp(join(tmpdir(), 'kinlight-chrome-'));
  const child = spawn(
    program,
    [
      '--headless=new',
      `--remote-debugging-port=${port}`,
      `--user-data-dir=${profile}`,
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-background-networking',
      '--disable-component-update',
      '--disable-extensions',
      '--disable-sync',
      '--force-color-profile=srgb',
      '--hide-scrollbars',
      '--lang=en-US',
      'about:blank',
    ],
    { stdio: 'ignore' },
  );
  const exited = new Promise((resolve) => child.once('exit', resolve));
  const stop = async () => {
    child.kill();
    await exited;
    await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  };
  try {
    return new Browser(await connect(port, child), stop);
  } catch (error) {
    await stop();
    throw error;
  }
}

async function connect(port, child) {
  const deadline = Date.now() + 20000;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) throw new Error(`Chrome stopped as it started, with status ${child.exitCode}.`);
    const version = await fetch(`http://127.0.0.1:${port}/json/version`).then((r) => r.json(), () => null);
    if (version) {
      const socket = new WebSocket(version.webSocketDebuggerUrl);
      await new Promise((resolve, reject) => {
        socket.addEventListener('open', resolve, { once: true });
        socket.addEventListener('error', () => reject(new Error('Chrome refused the DevTools connection.')), { once: true });
      });
      return socket;
    }
    await sleep(100);
  }
  throw new Error(`Chrome did not answer on port ${port}.`);
}

class Browser {
  #socket;
  #next = 1;
  #waiting = new Map();
  #sessions = new Map();

  constructor(socket, stop) {
    this.#socket = socket;
    this.stop = stop;
    socket.addEventListener('message', ({ data }) => {
      const message = JSON.parse(data);
      if (message.id) {
        const { resolve, reject, method } = this.#waiting.get(message.id);
        this.#waiting.delete(message.id);
        if (message.error) reject(new Error(`${method}: ${message.error.message}`));
        else resolve(message.result);
      } else this.#sessions.get(message.sessionId)?.(message.method, message.params);
    });
    socket.addEventListener('close', () => {
      for (const { reject } of this.#waiting.values()) reject(new Error('Chrome went away.'));
      this.#waiting.clear();
    });
  }

  send(method, params = {}, sessionId) {
    const id = this.#next++;
    return new Promise((resolve, reject) => {
      this.#waiting.set(id, { resolve, reject, method });
      this.#socket.send(JSON.stringify({ id, method, params, sessionId }));
    });
  }

  /** Opens a page that shares no storage with any other. `script` runs in it before the page's own. */
  async open({ width, height, scale, touch = false, still = true, script }) {
    const { browserContextId } = await this.send('Target.createBrowserContext');
    const { targetId } = await this.send('Target.createTarget', { url: 'about:blank', browserContextId, width, height });
    const { sessionId } = await this.send('Target.attachToTarget', { targetId, flatten: true });
    const send = (method, params) => this.send(method, params, sessionId);
    const page = new Page(send, { width, height, touch }, async () => {
      this.#sessions.delete(sessionId);
      await this.send('Target.disposeBrowserContext', { browserContextId });
    });
    this.#sessions.set(sessionId, (method, params) => page.heard(method, params));
    await Promise.all([send('Page.enable'), send('Runtime.enable'), send('Network.enable')]);
    await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: scale, mobile: touch });
    if (touch) await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
    await send('Emulation.setEmulatedMedia', {
      features: [
        { name: 'prefers-color-scheme', value: 'dark' },
        { name: 'prefers-reduced-motion', value: still ? 'reduce' : 'no-preference' },
      ],
    });
    if (script) await send('Page.addScriptToEvaluateOnNewDocument', { source: script });
    return page;
  }
}

/** Finds what a step names, in the page: an element that shows, matching `selector` and holding `text`, an exact match before a partial one. */
function locate(selector, text) {
  const words = (el) => (el.textContent + ' ' + (el.getAttribute('aria-label') ?? '')).replace(/\s+/g, ' ').trim();
  const shown = [...document.querySelectorAll(selector)].filter((el) => el.checkVisibility({ visibilityProperty: true, opacityProperty: true }));
  if (!text) return shown[0] ?? null;
  const own = (el) => el.textContent.replace(/\s+/g, ' ').trim();
  return shown.find((el) => own(el) === text) ?? shown.find((el) => own(el).startsWith(text)) ?? shown.find((el) => words(el).includes(text)) ?? null;
}

const named = (selector, text) => (text ? `"${text}" (${selector})` : selector);

export class Page {
  #send;
  #touch;
  #close;
  /** Requests under way: their addresses, by id. */
  #pending = new Map();
  #problems = [];

  constructor(send, { width, height, touch }, close) {
    this.#send = send;
    this.#touch = touch;
    this.#close = close;
    this.width = width;
    this.height = height;
  }

  close() {
    return this.#close();
  }

  heard(method, params) {
    switch (method) {
      case 'Network.requestWillBeSent':
        // Chrome never reports the end of a worker's own script to the page.
        if (!/\bworker\b/.test(params.request.url)) this.#pending.set(params.requestId, params.request.url);
        break;
      case 'Network.responseReceived':
        if (params.response.status >= 400) this.#problems.push(`${params.response.status} for ${params.response.url}`);
        break;
      case 'Network.loadingFinished':
        this.#pending.delete(params.requestId);
        break;
      case 'Network.loadingFailed':
        this.#pending.delete(params.requestId);
        if (!params.canceled) this.#problems.push(`a request failed: ${params.errorText}`);
        break;
      case 'Runtime.exceptionThrown':
        this.#problems.push(params.exceptionDetails.exception?.description ?? params.exceptionDetails.text);
        break;
      case 'Runtime.consoleAPICalled':
        if (params.type === 'error') this.#problems.push(`console: ${params.args.map((a) => a.value ?? a.description).join(' ')}`);
        break;
    }
  }

  /** Runs `fn` in the page with JSON arguments and gives back its JSON result. */
  async run(fn, ...args) {
    const expression = `(${fn})(...${JSON.stringify(args)})`;
    const { result, exceptionDetails } = await this.#send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
    return result.value;
  }

  async goto(url) {
    const { errorText } = await this.#send('Page.navigate', { url });
    if (errorText) throw new Error(`could not open ${url}: ${errorText}`);
    await this.until('the page to load', () => document.readyState === 'complete');
  }

  /** Waits until `fn` is true in the page. `what` ends the sentence "waited for …". */
  async until(what, fn, ...args) {
    const deadline = Date.now() + FIND_MS;
    while (!(await this.run(fn, ...args).catch(() => false))) {
      if (Date.now() > deadline) throw new Error(`waited for ${what}, and it did not come`);
      await sleep(50);
    }
  }

  see(selector, text) {
    return this.until(`${named(selector, text)} to show`, `(selector, text) => !!(${locate})(selector, text)`, selector, text);
  }

  gone(selector) {
    return this.until(`${selector} to go`, `(selector) => !(${locate})(selector)`, selector);
  }

  /** The middle of an element that a click there would reach, once it has stopped moving. */
  async #target(selector, text, at = 0.5) {
    await this.see(selector, text);
    const deadline = Date.now() + FIND_MS;
    let last = '';
    while (Date.now() < deadline) {
      const spot = await this.run(
        `(selector, text, at) => {
          const el = (${locate})(selector, text);
          if (!el) return null;
          el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
          const r = el.getBoundingClientRect();
          const x = r.x + r.width * at;
          const y = r.y + r.height / 2;
          const hit = document.elementFromPoint(x, y);
          return { x, y, clear: !!hit && (el.contains(hit) || hit.contains(el)) };
        }`,
        selector,
        text,
        at,
      );
      const now = JSON.stringify(spot);
      if (spot?.clear && now === last) return spot;
      last = now;
      await sleep(40);
    }
    throw new Error(`${named(selector, text)} is on the page, but something covers it or it never stops moving`);
  }

  async click(selector, text, at) {
    const { x, y } = await this.#target(selector, text, at);
    await this.clickAt(x, y);
  }

  async clickAt(x, y) {
    if (this.#touch) {
      await this.#send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
      await this.#send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      return;
    }
    const mouse = (type, more) => this.#send('Input.dispatchMouseEvent', { type, x, y, ...more });
    await mouse('mouseMoved');
    await mouse('mousePressed', { button: 'left', buttons: 1, clickCount: 1 });
    await mouse('mouseReleased', { button: 'left', clickCount: 1 });
    await this.#send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: -10, y: -10 });
  }

  async type(text) {
    for (const char of text) {
      await this.#send('Input.dispatchKeyEvent', { type: 'keyDown', key: char, text: char });
      await this.#send('Input.dispatchKeyEvent', { type: 'keyUp', key: char });
    }
  }

  async press(key, code) {
    const event = { key, code: key, windowsVirtualKeyCode: code };
    await this.#send('Input.dispatchKeyEvent', { type: 'rawKeyDown', ...event });
    await this.#send('Input.dispatchKeyEvent', { type: 'keyUp', ...event });
  }

  async drag(from, by) {
    const mouse = (type, x, y, more) => this.#send('Input.dispatchMouseEvent', { type, x, y, ...more });
    await mouse('mouseMoved', from.x, from.y);
    await mouse('mousePressed', from.x, from.y, { button: 'left', buttons: 1, clickCount: 1 });
    const steps = 12;
    for (let i = 1; i <= steps; i++) await mouse('mouseMoved', from.x + (by.x * i) / steps, from.y + (by.y * i) / steps, { button: 'left', buttons: 1 });
    await mouse('mouseReleased', from.x + by.x, from.y + by.y, { button: 'left', clickCount: 1 });
    await this.#send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: -10, y: -10 });
  }

  /** Rests the pointer on a point of the window. */
  async hover(x, y) {
    await this.#send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
  }

  /** Chooses the option of a select whose text starts with `option`. */
  async choose(selector, option) {
    await this.see(selector);
    const done = await this.run(
      (selector, option) => {
        const select = document.querySelector(selector);
        const found = [...select.options].find((o) => o.text.trim().startsWith(option));
        if (!found) return false;
        select.value = found.value;
        select.dispatchEvent(new Event('change', { bubbles: true }));
        return true;
      },
      selector,
      option,
    );
    if (!done) throw new Error(`${selector} offers nothing that starts with "${option}"`);
  }

  /** Whether the network, fonts and the pictures in view are all in. */
  async #loaded() {
    const ready = await this.run(
      () =>
        document.fonts.status === 'loaded' &&
        [...document.images].every((img) => {
          const { top, bottom } = img.getBoundingClientRect();
          return img.complete || bottom < 0 || top > innerHeight;
        }),
    );
    return ready && !this.#pending.size;
  }

  /** Waits for everything the page has asked for, whatever is moving. */
  async loaded() {
    const deadline = Date.now() + SETTLE_MS;
    let quiet = 0;
    while (quiet < 3) {
      if (Date.now() > deadline) throw new Error(`still loading ${[...this.#pending.values()].join(', ') || 'a picture or a font'}`);
      quiet = (await this.#loaded()) ? quiet + 1 : 0;
      await sleep(30);
    }
  }

  /** Stops the page's own CSS animations where they start, so that only setting their `currentTime` moves them. */
  async holdAnimations() {
    await this.#send('Animation.enable');
    await this.#send('Animation.setPlaybackRate', { playbackRate: 0 });
  }

  /** Waits for everything the page has asked for, then until two looks in a row at the page are the same. */
  async settle() {
    const deadline = Date.now() + SETTLE_MS;
    let last = null;
    while (Date.now() < deadline) {
      const still = await this.run(() => document.getAnimations().every((a) => a.playState !== 'running'));
      if (still && (await this.#loaded())) {
        const { data } = await this.#send('Page.captureScreenshot', { format: 'jpeg', quality: 60 });
        if (data === last) return;
        last = data;
      } else last = null;
      await sleep(120);
    }
    throw new Error(`the page never settled: ${this.#pending.size ? `still loading ${[...this.#pending.values()].join(', ')}` : 'something kept moving'}`);
  }

  /** The page as PNG bytes, whole or the part inside `clip`, a rectangle in CSS pixels. */
  async shot(clip) {
    const { data } = await this.#send('Page.captureScreenshot', { format: 'png', ...(clip && { clip: { ...clip, scale: 1 } }) });
    return Buffer.from(data, 'base64');
  }

  /** Throws if the page reported an error or a request failed since it opened. */
  check() {
    if (this.#problems.length) throw new Error(`the page reported a problem:\n  ${this.#problems.join('\n  ')}`);
  }
}
