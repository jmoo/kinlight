import { oneLine, printable } from './compile/diagnostics.js';
import { RefusedError } from './compile/paths.js';
import { build } from './commands/build.js';
import { check } from './commands/check.js';
import { CommandError, UsageError, type Io } from './commands/common.js';
import { exportFamily } from './commands/export.js';
import { importFamily } from './commands/import.js';
import { init } from './commands/init.js';
import { migrate } from './commands/migrate.js';
import { print } from './commands/print.js';
import { serve } from './commands/serve.js';
import { site } from './commands/site.js';
import { streets } from './commands/streets.js';
import { VERSION } from './version.js';

export const HELP = `kinlight ${VERSION}: a family tree drawn as a night sky.

Usage: kinlight <command> [options]

Commands:
  init <dir>        start a new family folder
  check [dir]       look for mistakes in a family folder
  migrate [dir]     bring an older family folder up to the current format
  streets [dir]     fetch the modern streets around places, for the map
  build [dir]       compile a family folder into a bundle
  serve [dir]       show the family in a browser, rebuilding on every change
  site [dir]        write a complete static website for any web host
  print [dir]       write cards of the sky to print, with a code that opens it
  import <file> <dir>
                    start a family folder from a GEDCOM file
  export [dir]      write a GEDCOM file for other family tree programs

Run kinlight <command> --help for the options and examples of each.
kinlight --version prints the version.`;

const COMMANDS: Record<string, (args: string[], io: Io) => Promise<number>> = {
  init,
  check,
  migrate,
  streets,
  build,
  serve,
  site,
  print,
  import: importFamily,
  export: exportFamily,
};

/** Runs one command. Everything it prints is made `printable`. */
export async function main(argv: string[], terminal: Io): Promise<number> {
  const io: Io = { ...terminal, out: (text) => terminal.out(printable(text)), err: (text) => terminal.err(printable(text)) };
  const [command, ...args] = argv;
  if (!command || command === '--help' || command === '-h' || command === 'help') {
    if (command === 'help' && args[0] && Object.hasOwn(COMMANDS, args[0])) return COMMANDS[args[0]]!(['--help'], io);
    io.out(HELP);
    return command ? 0 : 2;
  }
  if (command === '--version' || command === '-v' || command === 'version') {
    io.out(VERSION);
    return 0;
  }
  const run = Object.hasOwn(COMMANDS, command) ? COMMANDS[command] : undefined;
  if (!run) {
    io.err(`kinlight: unknown command "${command}". Run kinlight --help to see the commands.`);
    return 2;
  }
  try {
    return await run(args, io);
  } catch (error) {
    if (error instanceof UsageError) {
      io.err(`kinlight ${command}: ${error.message}`);
      io.err(`Run kinlight ${command} --help for the options.`);
      return 2;
    }
    if (error instanceof CommandError || error instanceof RefusedError) {
      // A refusal names a path, which a family's files may have written; a command's error may be several lines of its own.
      io.err(`kinlight ${command}: ${error instanceof RefusedError ? oneLine(error.message) : error.message}`);
      return 1;
    }
    throw error;
  }
}
