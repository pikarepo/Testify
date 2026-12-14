import type { Id } from 'app-shared';
import { canonicalText } from 'app-shared';
import { execute, query, queryOne } from '../../../../lib/db';
import { normalizeQuestionKind, nullableText } from '../question-kind';

/**
 * The only columns the extras fallback may write. Payload keys are mapped onto
 * these names above and never used as SQL identifiers.
 */
const IMPORT_PATCH_COLUMNS = ['question_kind', 'expected_answer', 'answer_hint'] as const;

interface ImportQuestionExtraPatch {
  prompt: string;
  patch: Record<string, unknown>;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

/**
 * Fallback source for databases where the 0018 columns exist but the
 * transactional importer wrapper was not deployed. Values are read straight
 * from the shared importQuestionDto payload; the RPC ignores unknown keys.
 */
function collectImportQuestionExtras(payload: unknown): ImportQuestionExtraPatch[] {
  const root = asRecord(payload);
  const chapters = root?.chapters;
  if (!Array.isArray(chapters)) return [];
  const extras: ImportQuestionExtraPatch[] = [];
  for (const chapter of chapters) {
    const topics = asRecord(chapter)?.topics;
    if (!Array.isArray(topics)) continue;
    for (const topic of topics) {
      const questions = asRecord(topic)?.questions;
      if (!Array.isArray(questions)) continue;
      for (const question of questions) {
        const source = asRecord(question);
        if (!source) continue;
        const prompt = typeof source.prompt === 'string' ? canonicalText(source.prompt) : '';
        const patch: Record<string, unknown> = {};
        if (source.questionKind !== undefined) {
          patch.question_kind = normalizeQuestionKind(source.questionKind);
        }
        if (source.expectedAnswer !== undefined) {
          patch.expected_answer = nullableText(source.expectedAnswer);
        }
        if (source.answerHint !== undefined) {
          patch.answer_hint = nullableText(source.answerHint);
        }
        if (prompt && Object.keys(patch).length > 0) extras.push({ prompt, patch });
      }
    }
  }
  return extras;
}

async function resolveImportSubjectId(payload: unknown): Promise<string | null> {
  const root = asRecord(payload);
  if (!root) return null;
  if (typeof root.subjectId === 'string' && root.subjectId) return root.subjectId;
  const subject = asRecord(root.subject);
  if (!subject) return null;
  if (typeof subject.id === 'string' && subject.id) return subject.id;
  if (typeof subject.slug === 'string' && subject.slug) {
    const row = await queryOne<{ id: Id }>(
      'select id from public.subjects where slug = $1',
      [subject.slug],
      'Could not resolve the imported subject.',
    );
    return row?.id ?? null;
  }
  return null;
}

interface ImportRow {
  id: Id;
  prompt: string;
  question_kind?: string | null;
  expected_answer?: string | null;
  answer_hint?: string | null;
}

/**
 * Idempotent fallback for partial/pre-0018 deployments: the columns exist
 * but the transactional RPC did not apply the payload's answer fields. On a
 * fully migrated database the RPC already wrote the same values, so only
 * rows that still differ are patched (no redundant double-write).
 */
async function persistImportQuestionExtras(payload: unknown): Promise<void> {
  const extras = collectImportQuestionExtras(payload);
  if (extras.length === 0) return;
  const subjectId = await resolveImportSubjectId(payload);
  if (!subjectId) return;

  const prompts = [...new Set(extras.map((entry) => entry.prompt))];
  const rowsById = new Map<string, ImportRow>();
  const idsByPrompt = new Map<string, string[]>();
  for (let i = 0; i < prompts.length; i += 100) {
    const rows = await query<ImportRow>(
      `select id, prompt, question_kind, expected_answer, answer_hint
         from public.questions
        where subject_id = $1 and prompt = any($2::text[])`,
      [subjectId, prompts.slice(i, i + 100)],
      'Could not resolve imported questions.',
    );
    for (const row of rows) {
      rowsById.set(row.id, row);
      const prompt = typeof row.prompt === 'string' ? canonicalText(row.prompt) : '';
      const ids = idsByPrompt.get(prompt) ?? [];
      if (!ids.includes(row.id)) ids.push(row.id);
      idsByPrompt.set(prompt, ids);
    }
  }

  const groups = new Map<string, { patch: Record<string, unknown>; ids: Id[] }>();
  for (const entry of extras) {
    for (const id of idsByPrompt.get(entry.prompt) ?? []) {
      const row = rowsById.get(id);
      if (!row) continue;
      const patch: Record<string, unknown> = {};
      if (entry.patch.question_kind !== undefined) {
        const kind = normalizeQuestionKind(entry.patch.question_kind);
        if (normalizeQuestionKind(row.question_kind) !== kind) patch.question_kind = kind;
      }
      if (
        entry.patch.expected_answer !== undefined &&
        (row.expected_answer ?? null) !== entry.patch.expected_answer
      ) {
        patch.expected_answer = entry.patch.expected_answer;
      }
      if (
        entry.patch.answer_hint !== undefined &&
        (row.answer_hint ?? null) !== entry.patch.answer_hint
      ) {
        patch.answer_hint = entry.patch.answer_hint;
      }
      if (Object.keys(patch).length === 0) continue;
      const key = JSON.stringify(
        Object.entries(patch).sort(([left], [right]) => left.localeCompare(right)),
      );
      const group = groups.get(key) ?? { patch, ids: [] };
      if (!group.ids.includes(id)) group.ids.push(id);
      groups.set(key, group);
    }
  }
  for (const group of groups.values()) {
    const keys = IMPORT_PATCH_COLUMNS.filter((key) => group.patch[key] !== undefined);
    const sets = keys.map((key, index) => `${key} = $${index + 1}::text`).join(', ');
    for (let i = 0; i < group.ids.length; i += 100) {
      await execute(
        `update public.questions set ${sets}
          where id = any($${keys.length + 1}::uuid[])`,
        [...keys.map((key) => group.patch[key]), group.ids.slice(i, i + 100)],
        'Could not save imported question answer fields.',
      );
    }
  }
}

export async function importBulk(payload: unknown): Promise<Record<string, unknown>> {
  const row = await queryOne<{ result: Record<string, unknown> | null }>(
    'select public.import_catalog_bulk($1::jsonb) as result',
    [JSON.stringify(payload)],
    'Could not import catalog data.',
  );
  await persistImportQuestionExtras(payload);
  return row?.result ?? {};
}
