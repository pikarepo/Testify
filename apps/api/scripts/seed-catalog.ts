/**
 * Catalog seeder (legacy filename, new import workflow).
 *
 * The old script inserted directly into semesters/classes/subjects/chapters/
 * topics/questions through PostgREST, deleted every question and chapter for
 * the subject, read the removed legacy `apps/api/data/question-bank` directory,
 * and had no way to send `questionKind`, `expectedAnswer` or `answerHint`.
 * That path bypassed the transactional importer and must not be revived.
 *
 * Supported path: `POST /api/catalog/import` (admin JWT) with a payload built
 * by `bun scripts/build-catalog-bank.ts` and stored in
 * `apps/api/data/catalog/applied-physics/`. This script validates one of those
 * files and calls the same `import_catalog_bulk` RPC used by that endpoint.
 * It is a dry run by default: nothing is written unless both
 * `CATALOG_IMPORT_FILE` and `CATALOG_IMPORT_APPLY=1` are provided.
 *
 *   CATALOG_IMPORT_FILE=applied-physics.json \
 *     bun --env-file=apps/api/.env apps/api/scripts/seed-catalog.ts
 *   CATALOG_IMPORT_FILE=applied-physics.json CATALOG_IMPORT_APPLY=1 \
 *     bun --env-file=apps/api/.env apps/api/scripts/seed-catalog.ts
 *
 * Questions are inserted without dedupe: import a file only once.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { CatalogImportDTOSchema } from 'app-shared';

const catalogDir = join(import.meta.dir, '../data/catalog/applied-physics');
const available = readdirSync(catalogDir)
  .filter((file) => file.endsWith('.json'))
  .sort();
const fileName = process.env.CATALOG_IMPORT_FILE;
if (!fileName || !available.includes(fileName)) {
  throw new Error(
    `Set CATALOG_IMPORT_FILE to one of: ${available.join(', ') || '(no JSON files found)'}`,
  );
}

const raw: unknown = JSON.parse(readFileSync(join(catalogDir, fileName), 'utf8'));
const parsed = CatalogImportDTOSchema.safeParse(raw);
if (!parsed.success) {
  console.error(`Invalid catalog payload ${fileName}:`);
  for (const issue of parsed.error.issues) {
    console.error(` - ${issue.path.join('.')}: ${issue.message}`);
  }
  throw new Error(`Catalog payload ${fileName} failed validation.`);
}

const questionCount = parsed.data.chapters.reduce(
  (sum, chapter) =>
    sum + chapter.topics.reduce((topicSum, topic) => topicSum + topic.questions.length, 0),
  0,
);
console.log(
  `Validated ${fileName}: ${parsed.data.chapters.length} chapters, ${questionCount} questions.`,
);

if (process.env.CATALOG_IMPORT_APPLY !== '1') {
  console.log('Dry run only; no database writes. Set CATALOG_IMPORT_APPLY=1 to import.');
} else {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!url || !key) {
    throw new Error('Set SUPABASE_URL and SUPABASE_SECRET_KEY (use --env-file=apps/api/.env).');
  }
  // Same call as CatalogRepository.importBulk() -> POST /api/catalog/import.
  // Migration 0018 wraps this RPC so question_kind, expected_answer and
  // answer_hint are committed in the same transaction.
  const response = await fetch(`${url}/rest/v1/rpc/import_catalog_bulk`, {
    method: 'POST',
    headers: {
      apikey: key,
      Authorization: `Bearer ${key}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ payload: parsed.data }),
  });
  if (!response.ok) {
    throw new Error(`${response.status} import_catalog_bulk: ${await response.text()}`);
  }
  console.log(`Imported ${fileName}:`, await response.json());
}
