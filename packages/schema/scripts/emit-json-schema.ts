import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { jsonSchema, names } from './json-schema.js';

const out = join(dirname(fileURLToPath(import.meta.url)), '../../../docs/src/spec/schemas');
mkdirSync(out, { recursive: true });
for (const name of names) writeFileSync(join(out, `${name}.schema.json`), `${JSON.stringify(jsonSchema(name), null, 2)}\n`);
console.log(`wrote ${names.length} schemas to ${out}`);
