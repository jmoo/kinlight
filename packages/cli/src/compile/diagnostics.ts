export type Severity = 'error' | 'warning';

export interface Diagnostic {
  severity: Severity;
  /** Relative to the family folder, with `/`. */
  file: string;
  line?: number;
  message: string;
}

export class Diagnostics {
  readonly list: Diagnostic[] = [];

  error(file: string, line: number | undefined, message: string): void {
    this.list.push(line === undefined ? { severity: 'error', file, message } : { severity: 'error', file, line, message });
  }

  warn(file: string, line: number | undefined, message: string): void {
    this.list.push(
      line === undefined ? { severity: 'warning', file, message } : { severity: 'warning', file, line, message },
    );
  }

  get errors(): Diagnostic[] {
    return this.list.filter((d) => d.severity === 'error');
  }

  get warnings(): Diagnostic[] {
    return this.list.filter((d) => d.severity === 'warning');
  }

  hasErrors(): boolean {
    return this.list.some((d) => d.severity === 'error');
  }
}

export function sortDiagnostics(list: Diagnostic[]): Diagnostic[] {
  return [...list].sort(
    (x, y) =>
      (x.severity === y.severity ? 0 : x.severity === 'error' ? -1 : 1) ||
      x.file.localeCompare(y.file) ||
      (x.line ?? 0) - (y.line ?? 0) ||
      x.message.localeCompare(y.message),
  );
}

/**
 * Text as it may be printed to a terminal: without the control characters that move the cursor or
 * recolor the screen, and without those that reorder the letters around them. Line breaks and tabs stay.
 */
export function printable(text: string): string {
  return text.replace(/[^\P{Cc}\n\t]|[\u202a-\u202e\u2066-\u2069]/gu, '');
}

/** Words from a family's files, kept from starting a line that would read as Kinlight's own. */
export function oneLine(text: string): string {
  return text.replace(/\s*[\r\n]\s*/g, ' ');
}

export function formatDiagnostic(d: Diagnostic): string {
  const where = d.line === undefined ? d.file : `${d.file}:${d.line}`;
  return oneLine(`${where}: ${d.severity === 'warning' ? 'warning: ' : ''}${d.message}`);
}

export function plural(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? '' : 's'}`;
}

export function countPeople(n: number): string {
  return plural(n, 'person').replace('persons', 'people');
}

export function summarize(list: Diagnostic[]): string {
  const errors = list.filter((d) => d.severity === 'error').length;
  const warnings = list.length - errors;
  if (errors === 0 && warnings === 0) return 'No problems found.';
  return `${plural(errors, 'error')}, ${plural(warnings, 'warning')}.`;
}
