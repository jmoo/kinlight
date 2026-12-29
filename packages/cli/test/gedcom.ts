import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { BundleData, SourcePerson } from '@kinlight/schema';
import { Diagnostics } from '../src/compile/diagnostics.js';
import { checkFamily, compileFamily } from '../src/compile/index.js';
import { readFamily, type FamilySource } from '../src/compile/read.js';
import { importGedcom, type Imported } from '../src/gedcom/import.js';
import { parseGedcom } from '../src/gedcom/read.js';
import { main } from '../src/main.js';
import { io, tempDir, type Captured } from './helpers.js';

/** The day that imports in tests are made on. */
export const TODAY = new Date('2026-01-01T00:00:00Z');

export const HEAD_551 = '0 HEAD\n1 SOUR TEST\n1 GEDC\n2 VERS 5.5.1\n2 FORM LINEAGE-LINKED\n1 CHAR UTF-8\n';
export const HEAD_7 = '0 HEAD\n1 GEDC\n2 VERS 7.0\n';

/** Lines under a `DEAT` that prove no death on `TODAY`, each on its own. */
export const NO_DEATHS = [
  ...['1961-present', '1961 to present', 'b. 1961', 'see 1961 census', 'age 62 in 2023', 'no death record found 2023', 'noch lebend 2019', 'en vie 2015', 'Private 1961', 'unknown if deceased', 'died? unknown', 'has not yet died'],
  ...['1953?', '(about 1953)', '(stillborn)', 'Deceased', 'INFANT', 'Unknown', '0000', 'INT 1961 (birth year)', '11 FEB 1699/00', '44 B.C.'],
  ...['BEF 2060', 'BET 1990 AND 2075', 'BET 2020 AND 2070', 'FROM 1961 TO 2060', 'ABT 2027', 'EST 2030', 'FEB 2026', '2 JAN 2026', '2090'],
  ...['AFT 1990', 'AFT 1915', 'FROM 1961', 'FROM 1917', 'FROM BEF 1880', 'TO 1950'],
  ...['@#DJULIAN@', '@#DJULIAN@ unknown', '@#DJULIAN@ 3 MAR 2060', '@#DHEBREW@ 1 TSH 5790', 'BEF @#DHEBREW@ 5790', 'AFT @#DJULIAN@ 1990', '@#DROMAN@ 1701'],
  ...['@#DHEBREW@ AFT 5750', '@#DJULIAN@ AFT 1990', '@#DJULIAN@ FROM 1990', '@#DJULIAN@ EST 2020', '@#DJULIAN@ NOT 1961', '@#DFRENCH R@ NOT 9', 'HEBREW AFT 5750', 'Julian Born 1961', '@#DHEBREW@ 3 MAR 5600', '@#DJULIAN@ 12 VEND 1701', 'FRENCH_R JULIAN 9', '1 JAN JULIAN 1961', 'JAN HEBREW 5600', '@#DHEBREW@ 99 TSH 5600', 'see JULIAN 1701', 'ABT 5 JULIAN 1701'],
].map((date) => `DATE ${date}`).concat(['PLAC Wexley', 'PLAC Private residence, Wexley', 'CAUS Cancer', 'AGE 62y', 'AGE 0y', 'TYPE natural', 'NOTE Died 1953', 'SOUR Register of 1953']);

/** Lines under a `DEAT` that each prove a death on `TODAY`. */
export const DEATHS = [
  ...['12 MAR 1931', 'ABT 1931', 'ABT 2015', 'ABT 2020', 'EST JUN 2025', 'ABT 2026', '2026', 'JAN 2026', 'BEF 1990', 'BEF 2026', 'BET 1930 AND 1935', 'FROM 1930 TO 1935', '2025', '1 JAN 2026', 'AFT 1880', 'AFT 1914', 'FROM 1880', 'FROM 1915'],
  ...['@#DFRENCH R@ 12 VEND 9', '@#DJULIAN@ 3 MAR 1701', '@#DJULIAN@ 11 FEB 1699/00', '@#DHEBREW@ 1 TSH 5600', 'ABT @#DJULIAN@ 1701', 'BET @#DJULIAN@ 1700 AND @#DJULIAN@ 3 MAR 1701', 'JULIAN 3 MAR 1701'],
].map((date) => `DATE ${date}`);

/** A 5.5.1 file with these records between its header and its trailer. */
export const ged = (records: string, head = HEAD_551): string => `${head}${records.trim()}\n0 TRLR\n`;

/** What import makes of the records, by person id. */
export function imported(records: string, head = HEAD_551): Imported & { who: Record<string, SourcePerson>; stories: Record<string, string> } {
  const result = importGedcom(parseGedcom(Buffer.from(ged(records, head))), TODAY)!;
  return {
    ...result,
    who: Object.fromEntries(result.people.map(({ id, data }) => [id, data])),
    stories: Object.fromEntries(result.people.map(({ id, story }) => [id, story])),
  };
}

/** What a sky built from the folder on `TODAY` holds. */
export async function published(dir: string): Promise<BundleData> {
  const { bundle, diagnostics } = await compileFamily(dir, { cacheDir: join(dir, '.kinlight', 'cache'), now: TODAY });
  if (!bundle) throw new Error(`the family has errors: ${JSON.stringify(diagnostics)}`);
  return JSON.parse(String(bundle.files.find(({ path }) => path.startsWith('data.'))!.bytes)) as BundleData;
}

/** Runs `kinlight import`, on `TODAY`, on a file with this content. */
export async function runImport(content: string | Buffer, { name = 'marsh.ged', args = [] as string[] } = {}): Promise<{ code: number; out: Captured; parent: string; dir: string }> {
  const parent = await tempDir();
  await writeFile(join(parent, name), content);
  const out = io(parent, { env: { SOURCE_DATE_EPOCH: String(TODAY.getTime() / 1000) } });
  const code = await main(['import', name, 'fam', ...args], out);
  return { code, out, parent, dir: join(parent, 'fam') };
}

/** Runs `kinlight export` on the folder, and gives what it wrote. */
export async function runExport(dir: string, args: string[] = []): Promise<{ code: number; out: Captured; text: string; path: string }> {
  const parent = await tempDir();
  const path = join(parent, 'out.ged');
  const out = io(parent);
  const code = await main(['export', dir, '--out', path, ...args], out);
  return { code, out, path, text: await readFile(path, 'utf8').catch(() => '') };
}

export async function errorsIn(dir: string): Promise<string[]> {
  const { diagnostics } = await checkFamily(dir);
  return diagnostics.filter(({ severity }) => severity === 'error').map(({ file, message }) => `${file}: ${message}`);
}

export async function sourceOf(dir: string): Promise<FamilySource> {
  return (await readFamily(dir, new Diagnostics()))!;
}

export async function writeAll(dir: string, files: Record<string, string>): Promise<void> {
  for (const [path, content] of Object.entries(files)) {
    await mkdir(join(dir, path, '..'), { recursive: true });
    await writeFile(join(dir, path), content);
  }
}

/** Numbers from 0 up to 1, the same ones for the same seed. */
export function randomFrom(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

export function picker(seed: number) {
  const random = randomFrom(seed);
  const below = (n: number) => Math.floor(random() * n);
  return { below, chance: (p: number) => random() < p, pick: <T>(list: readonly T[]): T => list[below(list.length)]! };
}
