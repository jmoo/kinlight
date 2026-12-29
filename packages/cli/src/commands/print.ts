import { mkdir, mkdtemp, realpath, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { readSiteAddress } from '@kinlight/schema';
import { BrowserError, installedBrowsers, type PrintJob } from '../browser.js';
import { parseBleed, parseSize, SIZE_NAMES, type CardSize } from '../cardsize.js';
import type { CompiledBundle } from '../compile/index.js';
import { refuseLinks } from '../compile/paths.js';
import { plural } from '../compile/diagnostics.js';
import { locateViewer, viewerMissing } from '../locate.js';
import { CommandError, UsageError, compileTo, familyDir, parse, type Io } from './common.js';
import { listen, sendFolders, untilStopped } from './serve.js';

export const PRINT_HELP = `Usage: kinlight print [dir] --url <address> [options]

Write cards to print and hand round: the family's sky, its name, and a code
that opens the site when a phone's camera sees it. Every constellation gets a
card of its own. Each card is a PDF and a PNG to look at first.

Options:
  --url <address>        the site the code opens (required unless --no-code)
  --size <size>          ${SIZE_NAMES.join(', ')}, or a measure
                         such as 7x5in or 180x120mm; may be repeated (default a5)
  --bleed <length>       also write a copy with this much more paper on every side,
                         for a print shop to trim, such as 0.125in or 3mm
  --constellation <id>   print only this constellation; may be repeated
  --title <words>        the title, in place of the family's own
  --subtitle <words>     the line under it; "" leaves it off
  --no-code              leave off the code and the address
  --out <dir>            where to write the cards (default: <dir>/print)
  --browser <path>       the Chrome, Chromium, Edge or Brave to print with
                         (default: CHROME, then the usual places)
  --open                 show the cards in your own browser, to print from there
  --viewer <dir>         use this built viewer instead of the bundled one

Examples:
  kinlight print my-family --url https://sky.example.org
  kinlight print my-family --url https://sky.example.org --size postcard --bleed 0.125in
  kinlight print my-family --no-code --size half-letter --size 7x5in`;

/** The print page, inside the viewer's folder. */
const PAGE = 'print/print.html';

interface Card extends PrintJob {
  name: string;
}

interface Plan {
  sizes: CardSize[];
  /** Inches; 0 is the card without bleed. */
  bleeds: number[];
  url: string | undefined;
  title: string | undefined;
  subtitle: string | undefined;
}

export async function print(args: string[], io: Io, stop?: Promise<void>): Promise<number> {
  const { values, positionals } = parse(args, {
    url: { type: 'string' },
    size: { type: 'string', multiple: true },
    bleed: { type: 'string' },
    constellation: { type: 'string', multiple: true },
    title: { type: 'string' },
    subtitle: { type: 'string' },
    'no-code': { type: 'boolean' },
    out: { type: 'string', short: 'o' },
    browser: { type: 'string' },
    open: { type: 'boolean' },
    viewer: { type: 'string' },
  });
  if (values.help) {
    io.out(PRINT_HELP);
    return 0;
  }
  if (!values['no-code'] && values.url === undefined) throw new UsageError('say which address the code opens with --url <address>, or leave the code off with --no-code');
  const plan: Plan = {
    sizes: readSizes(values.size ?? ['a5']),
    bleeds: values.bleed === undefined ? [0] : [0, good(parseBleed(values.bleed))],
    url: values['no-code'] ? undefined : siteAddress(values.url!),
    title: values.title,
    subtitle: values.subtitle,
  };

  const located = locateViewer(values.viewer, io.env, io.cwd);
  if (!located.dir) throw new CommandError(viewerMissing(located));
  const viewer = located.dir;
  if (!(await stat(join(viewer, PAGE)).then((s) => s.isFile(), () => false))) {
    throw new CommandError(`the viewer in ${viewer} has no print page (${PAGE}). Build it again with \`npm run build -w @kinlight/viewer\`.`);
  }

  const browsers = io.browsers ?? installedBrowsers;
  const named = values.browser ?? (io.env.CHROME || undefined);
  const browser = values.open ? null : await browsers.find(named, io.env, io.cwd);
  if (named !== undefined && !values.open && !browser) throw new CommandError(`there is no browser to run at ${named}, named by ${values.browser === undefined ? 'CHROME' : '--browser'}.`);

  const dir = familyDir(io, positionals[0]);
  const out = values.out ? resolve(io.cwd, values.out) : join(dir, 'print');
  if (!values.open) await refuseLinks(dir, out);
  const scratch = await realpath(await mkdtemp(join(tmpdir(), 'kinlight-print-')));
  try {
    const bundle = await compileTo(io, dir, join(scratch, 'bundle'), { quietWhenClean: true });
    if (!bundle) return 1;
    const ids = chosen(bundle, values.constellation);
    if (ids.length > 1 && (plan.title !== undefined || plan.subtitle !== undefined)) {
      throw new UsageError('--title and --subtitle are for one card; say which with --constellation <id>');
    }
    const folders = { viewer, bundle: join(scratch, 'bundle'), config: null, print: true };
    const served = await listen((req, res) => sendFolders(req, res, folders), 0, '127.0.0.1');
    try {
      const cards = planCards(served.url, out, ids, plan);
      if (browser) {
        for (const path of cards.flatMap(({ pdf, png }) => [pdf, png])) await refuseLinks(dir, path);
        await mkdir(out, { recursive: true });
        await browsers.print(browser, cards);
        io.out(`Wrote ${plural(cards.length, 'card')} to ${out}, each as a PDF to print and a PNG to look at:`);
        for (const { name } of cards) io.out(`  ${name}`);
        if (plan.url !== undefined) io.out('Scan one with a phone before you print the rest.');
        return 0;
      }
      if (!values.open) io.out('There is no Chrome, Chromium, Edge or Brave on this computer to write the files with, but your own browser can.');
      io.out('Open each card, then choose Print > Save as PDF. The page sets its own paper size.');
      for (const { name, url } of cards) io.out(`  ${name}: ${url}`);
      io.out('Press Ctrl+C when you are done.');
      if (values.open) browsers.open(cards[0]!.url);
      await (stop ?? untilStopped());
      return 0;
    } finally {
      await served.close();
    }
  } catch (error) {
    if (error instanceof BrowserError) throw new CommandError(error.message);
    throw error;
  } finally {
    await rm(scratch, { recursive: true, force: true });
  }
}

function good<T>(parsed: T | string): T {
  if (typeof parsed === 'string') throw new UsageError(parsed);
  return parsed;
}

function readSizes(written: string[]): CardSize[] {
  const sizes = written.map((text) => good(parseSize(text)));
  return [...new Map(sizes.map((size) => [size.label, size])).values()];
}

const EXAMPLE = 'such as https://sky.example.org';
const REFUSED = {
  scheme: `--url must be an http:// or https:// address, ${EXAMPLE}`,
  query: `--url is the address of the site itself, without \`?\` or \`#\`, ${EXAMPLE}`,
  login: '--url must not hold a name or a password: anyone who scans the card would have them',
};

/** The site's address, once it is known to be one a code can hold and add a constellation to. */
function siteAddress(written: string): string {
  const read = readSiteAddress(written);
  if (!read.ok) throw new UsageError(REFUSED[read.why]);
  return read.address;
}

/** The constellations to print, in the family's order; one empty id for a family without any. */
function chosen(bundle: CompiledBundle, wanted: string[] | undefined): string[] {
  const all = (bundle.manifest.family.constellations ?? []).map((c) => c.id);
  if (!wanted) return all.length ? all : [''];
  if (!all.length) throw new CommandError('this family has no constellations, so there is one card; leave out --constellation.');
  const unknown = wanted.find((id) => !all.includes(id));
  if (unknown !== undefined) throw new CommandError(`there is no constellation \`${unknown}\`. There is ${all.map((id) => `\`${id}\``).join(', ')}.`);
  return all.filter((id) => wanted.includes(id));
}

function planCards(served: string, out: string, ids: string[], { sizes, bleeds, url, title, subtitle }: Plan): Card[] {
  return ids.flatMap((id) =>
    sizes.flatMap(({ label, width, height }) =>
      bleeds.map((bleed) => {
        const page = new URL(PAGE, served);
        const asked = { c: id || undefined, w: width, h: height, bleed: bleed || undefined, url, title, subtitle };
        for (const [key, value] of Object.entries(asked)) if (value !== undefined) page.searchParams.set(key, String(value));
        const name = `${id || 'sky'}-${label}${bleed ? '-bleed' : ''}`;
        return { name: `${name}.pdf`, url: page.href, width: width + 2 * bleed, height: height + 2 * bleed, pdf: join(out, `${name}.pdf`), png: join(out, `${name}.png`) };
      }),
    ),
  );
}
