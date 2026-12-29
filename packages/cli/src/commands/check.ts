import { checkFamily } from '../compile/index.js';
import { plural } from '../compile/diagnostics.js';
import { familyDir, parse, printDiagnostics, type Io } from './common.js';

export const CHECK_HELP = `Usage: kinlight check [dir] [--json]

Check a family folder for mistakes without building it. Every problem is printed
as file:line: message, errors first, followed by the places and tags left out
because nothing shown leads to them, and how closely each old map fits the
ground. Exits with 1 if there are errors.

Options:
  --json     print the problems as JSON

Examples:
  kinlight check
  kinlight check my-family --json`;

const NAMED = 10;

function leftOut(ids: readonly string[], what: 'place' | 'tag'): string[] {
  if (ids.length === 0) return [];
  const named = ids.slice(0, NAMED).join(', ');
  const more = ids.length > NAMED ? ` and ${ids.length - NAMED} more` : '';
  return [`${plural(ids.length, what)} left out of the sky, because nothing shown in it leads there: ${named}${more}.`];
}

export async function check(args: string[], io: Io): Promise<number> {
  const { values, positionals } = parse(args, { json: { type: 'boolean' } });
  if (values.help) {
    io.out(CHECK_HELP);
    return 0;
  }
  const { diagnostics, seated, unpublished, maps } = await checkFamily(familyDir(io, positionals[0]));
  const errors = diagnostics.filter((d) => d.severity === 'error').length;
  if (values.json) {
    const fits = maps.map(({ text: _text, ...fit }) => fit);
    io.out(JSON.stringify({ errors, warnings: diagnostics.length - errors, diagnostics, unpublished, maps: fits }, null, 2));
  } else {
    const notes = [
      ...leftOut(unpublished.places, 'place'),
      ...leftOut(unpublished.tags, 'tag'),
      ...maps.map((m) => `${m.line === undefined ? m.file : `${m.file}:${m.line}`}: ${m.text}`),
    ];
    printDiagnostics(io, diagnostics, true, seated, notes);
  }
  return errors > 0 ? 1 : 0;
}
