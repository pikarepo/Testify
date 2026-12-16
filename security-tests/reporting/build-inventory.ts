import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

type Endpoint = {
  method: string;
  path: string;
  testFile: string;
};

const root = join(import.meta.dir, '..');
const files: string[] = [];

function walk(directory: string): void {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const fullPath = join(directory, entry.name);
    if (entry.isDirectory()) {
      walk(fullPath);
    } else if (entry.name.endsWith('.test.ts')) {
      files.push(fullPath);
    }
  }
}

walk(root);

const endpoints: Endpoint[] = [];
const seen = new Set<string>();

for (const file of files) {
  const text = readFileSync(file, 'utf8');
  const pattern = /api\.(get|post|patch|put|delete)\(\s*['"`]([^'"`]+)['"`]/g;
  let match: RegExpExecArray | null;

  while (true) {
    match = pattern.exec(text);
    if (match === null) {
      break;
    }
    const method = match[1].toUpperCase();
    const path = match[2];
    const key = `${method} ${path}`;

    if (seen.has(key)) {
      continue;
    }

    seen.add(key);
    endpoints.push({ method, path, testFile: file.replace(`${root}/`, '') });
  }
}

endpoints.sort((a, b) => `${a.method} ${a.path}`.localeCompare(`${b.method} ${b.path}`));

writeFileSync(
  join(import.meta.dir, 'endpoint-inventory.json'),
  `${JSON.stringify({ generatedAt: new Date().toISOString(), endpoints }, null, 2)}\n`,
);

console.log(`Wrote ${endpoints.length} discovered endpoints.`);
