/** Records the README's tour: a run through the example sky, drawn frame by frame on a clock of its own so that every movement is smooth. */

import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { delimiter, join } from 'node:path';

const SIZE = { width: 1040, height: 650, scale: 2 };
const GIF_WIDTH = 800;
/** Seconds each moving frame shows. ffmpeg reads the frames on a clock of 25 ticks a second, so this is a whole number of them. */
const FRAME = 0.08;
/** How much faster than life the viewer's movements run. */
const PACE = 1.65;

/**
 * Runs in the page before its own scripts. Time stands still but for `__advance(ms)`, which moves
 * the page's clock, its CSS animations and transitions, and its animation frames together.
 */
function ownClock() {
  let now = 0;
  let next = 1;
  let frames = new Map();
  const started = new WeakMap();
  performance.now = () => now;
  window.requestAnimationFrame = (callback) => {
    frames.set(next, callback);
    return next++;
  };
  window.cancelAnimationFrame = (id) => frames.delete(id);
  window.__advance = (ms) => {
    for (const animation of document.getAnimations()) if (!started.has(animation)) started.set(animation, now);
    now += ms;
    for (const animation of document.getAnimations()) {
      const time = now - started.get(animation);
      if (time >= animation.effect.getComputedTiming().endTime) animation.finish();
      else animation.currentTime = time;
    }
    const due = frames;
    frames = new Map();
    for (const callback of due.values()) callback(now);
  };
}

/** The tour, in order. `do` acts as a visitor would, `play` is the seconds of movement that follow and `hold` the seconds the last frame stays. */
const BEATS = [
  { hold: 0.9 },
  { do: (p) => p.click('.start button', 'Theodore Roosevelt'), play: 0.96, hold: 1.2 },
  { scroll: 'Pictures and papers', play: 0.56, hold: 1 },
  { do: (p) => p.click('.panel .close'), play: 0.24 },
  { do: (p) => p.click('#find'), play: 0.08 },
  ...[...'frank'].map((char) => ({ do: (p) => p.type(char), play: 0.08 })),
  { hold: 0.6 },
  { do: (p) => p.click('#find-results [role=option]', 'Franklin D. Roosevelt'), play: 0.96, hold: 0.3 },
  {
    do: async (p) => {
      await p.press('Escape', 27);
      await p.press('Escape', 27);
      await p.gone('.panel');
      await p.click('.down button');
      await p.see('canvas.ground');
    },
    play: 1.12,
    hold: 0.7,
  },
  { do: (p) => p.click('.places button', 'Springwood'), play: 1.12, hold: 0.9 },
  { do: (p) => p.click('.panel .chips button', 'Franklin D. Roosevelt'), play: 1.12, hold: 0.9 },
  { do: (p) => p.click('.panel .close'), play: 0.08 },
  { do: (p) => p.click('.panel .fly'), play: 1.12 },
  { do: (p) => p.click('.options button', 'Streets'), play: 0.16, hold: 1 },
  { do: (p) => p.click('.modes button', 'The sky'), play: 0.96 },
  {
    // Changing the layout with nobody chosen frames the whole sky again.
    do: async (p) => {
      await p.click('.modes button', 'Tree');
      await p.click('.modes button', 'Dome');
    },
    play: 0.8,
    hold: 0.8,
  },
];

const smooth = (t) => t * t * (3 - 2 * t);

/** Writes the tour to `file`, by way of frames in `folder`, and gives its length in seconds. */
export async function recordTour(browser, url, folder, file) {
  await mkdir(folder, { recursive: true });
  const page = await browser.open({ ...SIZE, still: false, script: `(${ownClock})()` });
  const frames = [];
  const advance = (seconds) => page.run('(ms) => __advance(ms)', seconds * 1000 * PACE);
  const play = async (seconds) => {
    for (let i = 0; i < Math.round(seconds / FRAME); i++) await advance(FRAME);
  };
  const snap = async () => {
    const name = `${String(frames.length).padStart(4, '0')}.png`;
    await writeFile(join(folder, name), await page.shot());
    frames.push({ name, seconds: FRAME });
  };
  try {
    await page.holdAnimations();
    await page.goto(url);
    await page.until('the introduction', () => !!document.querySelector('.splash .enter'));
    await page.loaded();
    await play(1);
    await page.click('.splash .enter');
    await page.gone('.splash');
    await play(3);
    await turnStreetsOff(page, play);
    await snap();
    for (const [i, beat] of BEATS.entries()) {
      try {
        await perform(page, beat, advance, snap);
      } catch (error) {
        throw new Error(`the tour stopped at step ${i + 1} of ${BEATS.length}: ${error.message}`);
      }
      frames.at(-1).seconds += beat.hold ?? 0;
    }
    page.check();
  } finally {
    await page.close();
  }
  await assemble(frames, folder, file);
  return frames.reduce((sum, f) => sum + f.seconds, 0);
}

/** Goes down to the land and back with nothing recorded, so that the tour can turn the streets on. */
async function turnStreetsOff(page, play) {
  await page.click('.down button');
  await page.see('canvas.ground');
  await page.loaded();
  await play(4);
  await page.click('.options button', 'Streets');
  await page.click('.modes button', 'The sky');
  await play(4);
  await page.see('.down button');
}

async function perform(page, beat, advance, snap) {
  await beat.do?.(page);
  await page.loaded();
  const count = Math.round((beat.play ?? 0) / FRAME);
  const travel = beat.scroll
    ? await page.run((name) => {
        const panel = document.querySelector('.panel');
        const heading = [...panel.querySelectorAll('h3')].find((h) => h.textContent.trim() === name);
        if (!heading) throw new Error(`the panel has no "${name}" heading`);
        return { from: panel.scrollTop, by: heading.getBoundingClientRect().top - 40 };
      }, beat.scroll)
    : null;
  for (let i = 1; i <= count; i++) {
    if (travel) {
      await page.run((top) => void (document.querySelector('.panel').scrollTop = top), travel.from + travel.by * smooth(i / count));
      await page.loaded();
    }
    await advance(FRAME);
    await snap();
  }
}

/** Runs a program by the variable that names it, from PATH, or from Nix. */
async function tool(name, args, cwd) {
  const own = process.env[name.toUpperCase()];
  const found = own ?? (process.env.PATH.split(delimiter).some((dir) => existsSync(join(dir, name))) ? name : null);
  const [program, ...rest] = found ? [found, ...args] : ['nix', 'shell', `nixpkgs#${name}`, '-c', name, ...args];
  await new Promise((resolve, reject) => {
    const child = spawn(program, rest, { cwd, stdio: ['ignore', 'ignore', 'pipe'] });
    let said = '';
    child.stderr.on('data', (chunk) => (said += chunk));
    child.once('error', (error) => reject(new Error(`cannot run ${program}: ${error.message}. Set ${name.toUpperCase()} to the path of ${name}.`)));
    child.once('exit', (status) => (status === 0 ? resolve() : reject(new Error(`${name} failed:\n${said}`))));
  });
}

async function assemble(frames, folder, file) {
  const list = frames.map((f) => `file '${f.name}'\nduration ${f.seconds.toFixed(2)}`).join('\n');
  // The list format drops the last duration unless the last file is named again.
  await writeFile(join(folder, 'frames.txt'), `${list}\nfile '${frames.at(-1).name}'\n`);
  const filter = [
    `scale=${GIF_WIDTH}:-1:flags=lanczos,split[a][b]`,
    '[a]palettegen=stats_mode=full[palette]',
    '[b][palette]paletteuse=dither=none:diff_mode=rectangle',
  ].join(';');
  await tool('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'concat', '-i', 'frames.txt', '-vf', filter, '-fps_mode', 'vfr', '-loop', '0', 'whole.gif'], folder);
  await tool('gifsicle', ['-O3', '--lossy=30', 'whole.gif', '-o', file], folder);
}
