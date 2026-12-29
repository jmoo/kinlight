import { oneLine, plural } from '../compile/diagnostics.js';
import { buildTime } from '../compile/index.js';
import { MigrateError, PartlyWritten, planMigration, type Migration, type Question } from '../migrate.js';
import { CommandError, familyDir, parse, type Io } from './common.js';

export const MIGRATE_HELP = `Usage: kinlight migrate [dir] [--check]

Bring a family folder written for an older Kinlight up to the current format,
in place. Comments, the order of keys and the stories are left as they are.
What only a person can decide is listed at the end; nothing is guessed.

Commit or copy the folder first, so that you can compare it afterward.
If any file cannot be changed safely, the command says which and changes none.

Options:
  --check    print every change without making any

Examples:
  kinlight migrate my-family --check
  kinlight migrate my-family`;

function printQuestions(io: Io, questions: readonly Question[]): void {
  for (const { ask, spots } of questions) {
    io.out(`\n${ask}`);
    for (const spot of spots) io.out(oneLine(`  ${spot}`));
  }
}

export async function migrate(args: string[], io: Io): Promise<number> {
  const { values, positionals } = parse(args, { check: { type: 'boolean' } });
  if (values.help) {
    io.out(MIGRATE_HELP);
    return 0;
  }
  let plan: Migration;
  try {
    plan = await planMigration(familyDir(io, positionals[0]), buildTime(io.env));
  } catch (error) {
    if (error instanceof MigrateError) throw new CommandError(error.message);
    throw error;
  }
  if (plan.changes.length === 0) {
    io.out('This folder is already in the current format. Nothing to change.');
    return 0;
  }
  const files = plural(new Set(plan.changes.map((c) => c.file)).size, 'file');
  const changes = plural(plan.changes.length, 'change');
  if (values.check) {
    for (const { file, line, text } of plan.changes) io.out(oneLine(`${file}:${line}: ${text}`));
    io.out(`\n${changes} to make in ${files}. Nothing was written.`);
    printQuestions(io, plan.questions);
  } else {
    let questions: Question[];
    try {
      questions = await plan.write();
    } catch (error) {
      if (error instanceof PartlyWritten) printQuestions(io, error.questions);
      if (error instanceof MigrateError) throw new CommandError(error.message);
      throw error;
    }
    io.out(`Made ${changes} in ${files}.`);
    printQuestions(io, questions);
  }
  if (plan.resumed) {
    io.out('\nAn earlier run was stopped before it finished. If it had already removed a `consent: false`, that person cannot be listed here. Look for it in the copy you made first.');
  }
  io.out(`\n${values.check ? 'Run the command without --check to make the changes.' : 'Now run `kinlight check` on the folder.'}`);
  return 0;
}
