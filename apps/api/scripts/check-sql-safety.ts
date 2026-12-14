/**
 * Static SQL-safety check for the API.
 *
 * The API builds every statement from fixed SQL text plus `$n` parameters.
 * This guard fails when a change:
 *   - adds a raw-SQL escape hatch,
 *   - puts a value inside SQL quotes ('${value}'),
 *   - interpolates a request-shaped value into SQL,
 *   - concatenates SQL text,
 *   - writes a LIKE/ILIKE pattern that is not a parameter.
 *
 * Dynamic identifiers are covered by the compiler instead: every dynamic SET or
 * WHERE column is typed with a literal union, so a non-allowlisted name does not
 * build. Keep it that way; do not widen those unions to `string`.
 *
 * Usage: bun apps/api/scripts/check-sql-safety.ts
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const API_ROOT = join(import.meta.dir, '..');
const PROJECT_ROOT = join(API_ROOT, '..');
const SKIPPED_DIRECTORIES = new Set(['node_modules', 'dist', 'tests', '__tests__']);

/** A template literal that looks like a SQL statement, not a log message. */
const SQL_KEYWORD =
  /\b(?:select\s+[\w*(]|insert\s+into|update\s+public\.|delete\s+from|order\s+by|where\s+[\w(])/i;

interface Rule {
  name: string;
  pattern: RegExp;
  hint: string;
}

const ESCAPE_HATCH: Rule = {
  name: 'raw-sql-escape',
  pattern: /\bsql\.raw\s*\(|\.raw\s*\(/,
  hint: 'Never bypass parameter binding with a raw SQL helper.',
};

const SQL_RULES: Rule[] = [
  {
    name: 'quoted-interpolation',
    pattern: /'[ \t]*\$\{/,
    hint: 'Pass the value as a $n parameter; do not put it inside SQL quotes.',
  },
  {
    name: 'request-value-interpolation',
    pattern:
      /\$\{\s*(?:req|request|body|input|query|payload|search|term|sort|sortBy|sortOrder|params\[|filters\[)/,
    hint: 'Request data must never be interpolated into SQL text.',
  },
  {
    name: 'sql-concatenation',
    pattern: /\b(?:text|sql)\s*\+=|\bquery(?:One)?\s*\(\s*['"][^'"]*['"]\s*\+/,
    hint: 'Build SQL from fixed fragments and parameters, never by concatenation.',
  },
  {
    name: 'unparameterised-like',
    pattern: /\bi?like\s+(?!\$\d)/i,
    hint: 'A LIKE or ILIKE pattern must be a $n parameter.',
  },
];

const LITERAL = /`(?:[^`\\]|\\.)*`/gs;

interface Finding {
  file: string;
  line: number;
  rule: string;
  hint: string;
}

function listSourceFiles(directory: string): string[] {
  const files: string[] = [];
  for (const name of readdirSync(directory)) {
    const path = join(directory, name);
    if (statSync(path).isDirectory()) {
      if (SKIPPED_DIRECTORIES.has(name)) continue;
      files.push(...listSourceFiles(path));
      continue;
    }
    if (name.endsWith('.ts')) files.push(path);
  }
  return files;
}

function lineAt(text: string, index: number): number {
  let line = 1;
  for (let cursor = 0; cursor < index && cursor < text.length; cursor += 1) {
    if (text[cursor] === '\n') line += 1;
  }
  return line;
}

function withGlobalFlag(pattern: RegExp): RegExp {
  return pattern.global ? pattern : new RegExp(pattern.source, `${pattern.flags}g`);
}

function scanFile(path: string): Finding[] {
  const text = readFileSync(path, 'utf8');
  const file = relative(PROJECT_ROOT, path);
  const findings: Finding[] = [];

  for (const match of text.matchAll(withGlobalFlag(ESCAPE_HATCH.pattern))) {
    findings.push({
      file,
      line: lineAt(text, match.index ?? 0),
      rule: ESCAPE_HATCH.name,
      hint: ESCAPE_HATCH.hint,
    });
  }

  for (const block of text.matchAll(LITERAL)) {
    const sql = block[0];
    if (!SQL_KEYWORD.test(sql)) continue;
    for (const rule of SQL_RULES) {
      for (const match of sql.matchAll(withGlobalFlag(rule.pattern))) {
        findings.push({
          file,
          line: lineAt(text, (block.index ?? 0) + (match.index ?? 0)),
          rule: rule.name,
          hint: rule.hint,
        });
      }
    }
  }
  return findings;
}

const files = listSourceFiles(API_ROOT);
const findings = files.flatMap(scanFile);

if (findings.length > 0) {
  for (const finding of findings) {
    console.error(`${finding.file}:${finding.line}  [${finding.rule}] ${finding.hint}`);
  }
  console.error(`\nSQL safety check failed: ${findings.length} unsafe statement(s).`);
  process.exit(1);
}

console.log(`SQL safety check passed: ${files.length} files, no unsafe SQL construction.`);
