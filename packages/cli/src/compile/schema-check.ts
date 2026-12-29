import { OWN_KEY_PREFIX } from '@kinlight/schema';
import type { z } from 'zod';
import type { Diagnostics } from './diagnostics.js';
import type { PathSegment, YamlFile } from './yaml.js';

type Issue = z.core.$ZodIssue;

const TYPE_WORDS: Record<string, string> = {
  string: 'text',
  number: 'a number',
  int: 'a whole number',
  boolean: 'true or false',
  object: 'a set of keys',
  array: 'a list',
  record: 'a set of keys',
};

export function describePath(path: readonly PathSegment[]): string {
  if (path.length === 0) return 'the file';
  let text = '';
  for (const segment of path) {
    text += typeof segment === 'number' ? `[${segment + 1}]` : text ? `.${segment}` : segment;
  }
  return `\`${text}\``;
}

function closest(word: string, options: readonly string[]): string | undefined {
  let best: string | undefined;
  let bestDistance = Infinity;
  for (const option of options) {
    const d = distance(word.toLowerCase(), option.toLowerCase());
    if (d < bestDistance) {
      best = option;
      bestDistance = d;
    }
  }
  return bestDistance <= Math.max(2, Math.floor(word.length / 3)) ? best : undefined;
}

function distance(a: string, b: string): number {
  const row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let previous = row[0]!;
    row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const current = row[j]!;
      row[j] = Math.min(row[j]! + 1, row[j - 1]! + 1, previous + (a[i - 1] === b[j - 1] ? 0 : 1));
      previous = current;
    }
  }
  return row[b.length]!;
}

function pickUnionBranch(issue: Extract<Issue, { code: 'invalid_union' }>): Issue[] | null {
  const plausible = issue.errors.filter(
    (branch) => !branch.some((inner) => inner.code === 'invalid_type' && inner.path.length === 0),
  );
  return plausible.length === 1 ? plausible[0]! : null;
}

function flatten(issue: Issue, base: readonly PathSegment[]): { path: PathSegment[]; issue: Issue }[] {
  const path = [...base, ...(issue.path as PathSegment[])];
  if (issue.code === 'invalid_union') {
    const branch = pickUnionBranch(issue);
    if (branch) return branch.flatMap((inner) => flatten(inner, path));
  }
  return [{ path, issue }];
}

function message(issue: Issue, path: PathSegment[], knownKeys: (path: PathSegment[]) => string[]): string {
  const where = describePath(path);
  switch (issue.code) {
    case 'unrecognized_keys': {
      const known = knownKeys(path);
      return issue.keys
        .map((key) => {
          const guess = closest(key, known);
          const at = path.length ? ` in ${where}` : '';
          return guess
            ? `unknown key \`${key}\`${at}. Did you mean \`${guess}\`?`
            : `unknown key \`${key}\`${at}. Known keys are: ${known.join(', ')}.`;
        })
        .join(' ');
    }
    case 'invalid_value':
      if (issue.values.length === 1) return `${where} must be ${JSON.stringify(issue.values[0])}.`;
      return `${where} must be one of: ${issue.values.map((v) => String(v)).join(', ')}.`;
    case 'invalid_type': {
      if (issue.message.includes('received undefined')) return `${where} is required.`;
      const expected = TYPE_WORDS[issue.expected] ?? issue.expected;
      return `${where} should be ${expected}.`;
    }
    case 'invalid_key': {
      const inner = issue.issues[0];
      return `\`${String(path[path.length - 1])}\` is not a valid id: ${inner?.message ?? 'see the format'}.`;
    }
    case 'invalid_union':
      // Zod's own message for a union; any other was written in the schema to say what the forms are.
      if (issue.message === 'Invalid input') return `${where} is not written in a form Kinlight understands.`;
      return `${where}: ${issue.message}.`;
    case 'too_small':
      if (issue.origin === 'string') return `${where} is empty.`;
      // A minimum the schema explains in its own words.
      if (!issue.message.startsWith('Too small')) return `${where}: ${issue.message}.`;
      return `${where} is too small: the least it can be is ${String(issue.minimum)}.`;
    case 'too_big':
      if (!issue.message.startsWith('Too big')) return `${where}: ${issue.message}.`;
      return `${where} is too large: the most it can be is ${String(issue.maximum)}.`;
    default:
      return `${where}: ${issue.message}.`;
  }
}

/** `value` without the family's own `x-` keys, at any depth. */
export function withoutOwnKeys(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(withoutOwnKeys);
  if (typeof value !== 'object' || value === null) return value;
  return Object.fromEntries(Object.entries(value).flatMap(([key, inner]) => (key.startsWith(OWN_KEY_PREFIX) ? [] : [[key, withoutOwnKeys(inner)]])));
}

/**
 * Validates `value`, the family's own keys aside, against `schema`, reporting each problem at its line in the YAML.
 * `knownKeys` names the keys allowed at a path, for "did you mean" suggestions.
 */
export function checkSchema<S extends z.ZodType>(
  schema: S,
  yaml: YamlFile,
  file: string,
  diagnostics: Diagnostics,
  knownKeys: (path: PathSegment[]) => string[],
  value: unknown = yaml.value,
): z.infer<S> | null {
  const result = schema.safeParse(withoutOwnKeys(value));
  if (result.success) return result.data;
  for (const top of result.error.issues) {
    for (const { path, issue } of flatten(top, [])) {
      const linePath = issue.code === 'unrecognized_keys' && issue.keys[0] !== undefined ? [...path, issue.keys[0]] : path;
      diagnostics.error(file, yaml.lineOf(linePath), message(issue, path, knownKeys).replace(/\.\.$/, '.'));
    }
  }
  return null;
}
