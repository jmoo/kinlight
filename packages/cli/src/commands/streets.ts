import { mkdir, stat } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { WebUrl, type BundleAreaPiece, type SourcePlace } from '@kinlight/schema';
import { readArea } from '../compile/area.js';
import { Diagnostics, oneLine, plural } from '../compile/diagnostics.js';
import { writeAtomically } from '../compile/media.js';
import { RefusedError, refuseLinks } from '../compile/paths.js';
import { PLACES_FILE, readFamily, resolveSourceFile } from '../compile/read.js';
import { readStreets } from '../compile/streets.js';
import { reason } from '../migrate.js';
import { OSM_CREDIT, OVERPASS_ENDPOINT, OverpassError, halves, overpassHttp, overpassQuery, placesBeyond, placesInside, streetBoxes, streetLines, streetsGeoJson, type Box, type PlaceInside, type StreetBoxes } from '../overpass.js';
import { CommandError, UsageError, familyDir, parse, printDiagnostics, type Io } from './common.js';

export const STREETS_HELP = `Usage: kinlight streets [dir] [place…] [--refresh] [--endpoint <url>]

Fetch the modern streets and water around places from OpenStreetMap, for the
map. A place is fetched only if its entry in places.yaml names a file with
\`streets:\`, and only if that file does not exist yet. Name places to fetch
only those.

This is the only kinlight command that uses the network. For each place it
sends two boxes on the map around it and the places within it, which it prints
first, and nothing else.

Options:
  --refresh          fetch again, replacing streets files that already
                     exist. No other file is ever written over
  --endpoint <url>   the Overpass server to ask (default: ${OVERPASS_ENDPOINT})

Examples:
  kinlight streets my-family
  kinlight streets my-family thornbury-farm --refresh`;

/** Places named in the list of those beyond a close box; the rest are counted. */
const BEYOND_NAMED = 8;

interface Wanted {
  id: string;
  place: SourcePlace;
  written: string;
  /** Where the file goes, inside the family folder. */
  target: string;
  boxes: StreetBoxes;
}

export async function streets(args: string[], io: Io): Promise<number> {
  const { values, positionals } = parse(args, { refresh: { type: 'boolean' }, endpoint: { type: 'string' } }, Infinity);
  if (values.help) {
    io.out(STREETS_HELP);
    return 0;
  }
  const endpoint = values.endpoint ?? OVERPASS_ENDPOINT;
  if (!WebUrl.safeParse(endpoint).success) throw new UsageError(`--endpoint must be an http or https address, such as ${OVERPASS_ENDPOINT}`);

  const diagnostics = new Diagnostics();
  const source = await readFamily(familyDir(io, positionals[0]), diagnostics);
  const placeErrors = diagnostics.list.filter((d) => d.severity === 'error' && (!source || d.file === PLACES_FILE));
  if (!source || placeErrors.length) {
    printDiagnostics(io, placeErrors);
    return 1;
  }

  const named = positionals.slice(1);
  for (const id of named) {
    if (!Object.hasOwn(source.places, id)) throw new CommandError(`there is no place \`${id}\` in ${PLACES_FILE}.`);
    if (source.places[id]!.streets === undefined) throw new CommandError(`\`${id}\` has no \`streets\` in ${PLACES_FILE}. Add \`streets: streets/${id}.geojson\` to it first.`);
  }
  const ids = named.length ? [...new Set(named)] : Object.keys(source.places).sort().filter((id) => source.places[id]!.streets !== undefined);
  if (!ids.length) {
    throw new CommandError(`no place in ${PLACES_FILE} has \`streets\`. Add \`streets: streets/<place id>.geojson\` to each place whose streets you want, then run this again.`);
  }

  const wanted: Wanted[] = [];
  for (const id of ids) {
    const place = source.places[id]!;
    const written = place.streets!;
    if (!values.refresh && (await resolveSourceFile(source.root, written)).ok) {
      io.out(`${oneLine(place.name)}: ${oneLine(written)} is already there; --refresh fetches it again.`);
      continue;
    }
    const target = resolve(source.root, written);
    await refuseOtherFiles(source.root, source.places, id, target);
    const inside = await Promise.all(placesInside(source.places, id).map((child) => insideOf(source.root, child, source.places[child]!)));
    wanted.push({ id, place, written, target, boxes: streetBoxes(place, await landOf(source.root, id, place), inside) });
  }
  if (!wanted.length) return 0;

  io.out(`Asking ${endpoint} for the roads and water in these boxes, and sending nothing else:`);
  for (const { id, place, written, boxes } of wanted) {
    io.out(`  ${oneLine(place.name)} (${id}) → ${oneLine(written)}`);
    io.out(`    close: ${describe(boxes.close)}`);
    io.out(`    wide:  ${describe(boxes.wide)}`);
    const beyond = placesBeyond(source.places, id, boxes.close).map((other) => `${oneLine(source.places[other]!.name)} (${other})`);
    if (!beyond.length) continue;
    const more = beyond.length > BEYOND_NAMED ? ` and ${beyond.length - BEYOND_NAMED} more` : '';
    io.out(`    beyond the close box, so only main roads reach them: ${beyond.slice(0, BEYOND_NAMED).join(', ')}${more}. A place with its own \`streets\` gets every street around it.`);
  }

  const overpass = io.overpass ?? overpassHttp();
  let kept = '';
  for (const { id, place, written, target, boxes } of wanted) {
    let text: string;
    let count: number;
    try {
      const lines = streetLines(await overpass(endpoint, overpassQuery(boxes)), boxes);
      text = streetsGeoJson(lines, OSM_CREDIT);
      count = lines.length;
    } catch (error) {
      if (!(error instanceof OverpassError)) throw error;
      throw new CommandError(
        oneLine(`${endpoint} ${error.message} for ${place.name} (${id}).${kept} Try again later; places whose file is there are skipped.`),
      );
    }
    // The server can take minutes, and anything may have been put there since the first look.
    try {
      await refuseOtherFiles(source.root, source.places, id, target);
      if (!values.refresh && (await resolveSourceFile(source.root, written)).ok) {
        throw new CommandError(oneLine(`${PLACES_FILE}, \`${id}\`: ${written} came to be there while the server was asked, and is left as it is. Add --refresh to fetch over it.`));
      }
    } catch (error) {
      if (!(error instanceof CommandError || error instanceof RefusedError)) throw error;
      throw new CommandError(oneLine(`${error.message}${kept}`));
    }
    try {
      await mkdir(dirname(target), { recursive: true });
      await writeAtomically(target, text);
    } catch (error) {
      throw new CommandError(oneLine(`${PLACES_FILE}, \`${id}\`: ${written} could not be written: ${reason(error)}.${kept}`));
    }
    kept = ' The files already written are kept.';
    io.out(`${oneLine(place.name)}: ${plural(count, 'line')}, ${kilobytes(Buffer.byteLength(text))}, in ${oneLine(written)}.`);
  }
  return 0;
}

/**
 * Throws unless `target`, where `streets` of `id` leads as written, is free or holds a streets file of `id`
 * alone. It is written over, so it must not be able to be a person's file, the family's settings, or land
 * someone drew. Call it right before writing too.
 */
async function refuseOtherFiles(root: string, places: Record<string, SourcePlace>, id: string, target: string): Promise<void> {
  const written = places[id]!.streets!;
  const resolved = await resolveSourceFile(root, written);
  if (!resolved.ok && !resolved.missing) throw new CommandError(oneLine(`${PLACES_FILE}, \`${id}\`: ${resolved.message}`));
  await refuseLinks(root, target);
  if (!/\.(geo)?json$/i.test(written)) {
    throw new CommandError(
      oneLine(`${PLACES_FILE}, \`${id}\`: \`streets\` names ${written}, and this command writes only a file whose name ends in .geojson or .json. Name one of its own, such as streets/${id}.geojson.`),
    );
  }
  for (const [land, { area }] of Object.entries(places)) {
    if (area === undefined || !(await sameFile(resolve(root, area), target))) continue;
    throw new CommandError(oneLine(`${PLACES_FILE}, \`${id}\`: \`streets\` names ${written}, which is the \`area\` of \`${land}\`. Give the streets a file of their own, such as streets/${id}.geojson.`));
  }
  for (const [other, { streets }] of Object.entries(places)) {
    if (other === id || streets === undefined) continue;
    const theirs = resolve(root, streets);
    const own = `Give each its own, such as streets/${id}.geojson.`;
    if (theirs !== target && foldedPath(theirs) === foldedPath(target)) {
      throw new CommandError(
        oneLine(`${PLACES_FILE}: \`${other}\` and \`${id}\` name streets files, ${streets} and ${written}, that differ only in capitals or in how a letter is spelled. Many disks keep those as one file. ${own}`),
      );
    }
    if (await sameFile(theirs, target)) throw new CommandError(oneLine(`${PLACES_FILE}: \`${other}\` and \`${id}\` name the same streets file, ${written}. ${own}`));
  }
  if (!resolved.ok) return;
  const read = await readStreets(resolved.path, written, id).catch((error: unknown) => {
    throw new CommandError(oneLine(`${PLACES_FILE}, \`${id}\`: ${written} could not be read: ${reason(error)}.`));
  });
  if (!read.ok) {
    throw new CommandError(
      oneLine(`${PLACES_FILE}, \`${id}\`: \`streets\` names ${written}, which is already there and is not a streets file, so it is not written over. Give the streets a file of their own, such as streets/${id}.geojson, or delete this one if nothing needs it.`),
    );
  }
}

/**
 * The form shared by paths that a disk ignoring capitals and the spelling of letters takes for one. It leans
 * toward calling two names one: a few that every disk tells apart share a form too.
 */
const foldedPath = (path: string) => path.normalize('NFKC').toLowerCase().toUpperCase().toLowerCase().normalize('NFKC');

/** Whether two paths are one, or lead to one file through links or a different spelling. */
async function sameFile(a: string, b: string): Promise<boolean> {
  if (a === b) return true;
  const [x, y] = await Promise.all([a, b].map((path) => stat(path, { bigint: true }).catch(() => null)));
  return !!x && !!y && x.dev === y.dev && x.ino === y.ino;
}

async function landOf(root: string, id: string, place: SourcePlace): Promise<BundleAreaPiece[] | undefined> {
  if (place.area === undefined) {
    if (place.lat === undefined || place.lon === undefined) {
      throw new CommandError(`\`${id}\` has \`streets\` but no \`lat\` and \`lon\` or \`area\`, so there is no telling where its streets are. Add them first.`);
    }
    return undefined;
  }
  const resolved = await resolveSourceFile(root, place.area);
  const area = resolved.ok ? await readArea(resolved.path, place.area) : resolved;
  if (!area.ok) throw new CommandError(oneLine(`${PLACES_FILE}, \`${id}\`: ${area.message}`));
  return area.pieces;
}

async function insideOf(root: string, id: string, place: SourcePlace): Promise<PlaceInside> {
  if (place.area === undefined) return { kind: place.kind, lat: place.lat, lon: place.lon };
  return { kind: place.kind, lat: place.lat, lon: place.lon, area: await landOf(root, id, place) };
}

function describe(box: Box): string {
  return `latitude ${box.south} to ${box.north}, longitude ${halves(box).map(({ west, east }) => `${west} to ${east}`).join(' and ')}`;
}

function kilobytes(bytes: number): string {
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}
