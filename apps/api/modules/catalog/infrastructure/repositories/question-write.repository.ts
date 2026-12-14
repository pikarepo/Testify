import type { CatalogQuestion, Id } from 'app-shared';
import { execute, query, queryOne, requireRow } from '../../../../lib/db';
import { normalizeQuestionKind, nullableText } from '../question-kind';
import {
  QUESTION_COLUMNS,
  type QuestionRow,
  type QuestionUpdateInput,
  type QuestionWriteInput,
  toQuestion,
} from './catalog-shared';

const WRITE_COLUMNS =
  'subject_id, chapter_id, topic_id, prompt, concept, difficulty, type, options, correct_option, position, question_kind, expected_answer, answer_hint';

function insertValues(input: QuestionWriteInput): unknown[] {
  return [
    input.subjectId,
    input.chapterId,
    input.topicId,
    input.prompt,
    input.concept,
    input.difficulty,
    input.type,
    JSON.stringify(input.options ?? []),
    input.correctOption ?? null,
    input.position,
    normalizeQuestionKind(input.questionKind),
    nullableText(input.expectedAnswer),
    nullableText(input.answerHint),
  ];
}

function insertGroup(index: number): string {
  const base = index * 13;
  const placeholders = Array(13)
    .fill(0)
    .map((_, field) => (field === 7 ? `$${base + field + 1}::jsonb` : `$${base + field + 1}`));
  return `(${placeholders.join(', ')})`;
}

async function insertQuestions(
  inputs: QuestionWriteInput[],
  fallback: string,
): Promise<CatalogQuestion[]> {
  if (inputs.length === 0) return [];
  const questions: CatalogQuestion[] = [];
  const CHUNK = 500;
  for (let start = 0; start < inputs.length; start += CHUNK) {
    const chunk = inputs.slice(start, start + CHUNK);
    const rows = await query<QuestionRow>(
      `insert into public.questions (${WRITE_COLUMNS})
       values ${chunk.map((_, index) => insertGroup(index)).join(', ')}
       returning ${QUESTION_COLUMNS}`,
      chunk.flatMap(insertValues),
      fallback,
    );
    questions.push(...rows.map(toQuestion));
  }
  return questions;
}

export async function createQuestion(input: QuestionWriteInput): Promise<CatalogQuestion> {
  const rows = await insertQuestions([input], 'Could not create the question.');
  return requireRow(rows[0], 'Could not create the question.');
}

export function createQuestions(inputs: QuestionWriteInput[]): Promise<CatalogQuestion[]> {
  return insertQuestions(inputs, 'Could not upload the questions.');
}

/** The only columns `updateQuestion` may write. No other identifier compiles. */
type QuestionColumn =
  | 'chapter_id'
  | 'topic_id'
  | 'prompt'
  | 'concept'
  | 'difficulty'
  | 'type'
  | 'options'
  | 'correct_option'
  | 'position'
  | 'question_kind'
  | 'expected_answer'
  | 'answer_hint';

export async function updateQuestion(id: Id, input: QuestionUpdateInput): Promise<CatalogQuestion> {
  const columns: string[] = [];
  const values: unknown[] = [];
  const set = (column: QuestionColumn, value: unknown) => {
    values.push(value);
    columns.push(`${column} = $${values.length}`);
  };
  if (input.chapterId !== undefined) set('chapter_id', input.chapterId);
  if (input.topicId !== undefined) set('topic_id', input.topicId);
  if (input.prompt !== undefined) set('prompt', input.prompt);
  if (input.concept !== undefined) set('concept', input.concept);
  if (input.difficulty !== undefined) set('difficulty', input.difficulty);
  if (input.type !== undefined) set('type', input.type);
  if (input.options !== undefined) {
    set('options', input.options === null ? null : JSON.stringify(input.options));
    columns[columns.length - 1] += '::jsonb';
  }
  if (input.correctOption !== undefined) set('correct_option', input.correctOption);
  if (input.position !== undefined) set('position', input.position);
  if (input.questionKind !== undefined) {
    set('question_kind', normalizeQuestionKind(input.questionKind));
  }
  if (input.expectedAnswer !== undefined) {
    set('expected_answer', nullableText(input.expectedAnswer));
  }
  if (input.answerHint !== undefined) set('answer_hint', nullableText(input.answerHint));
  if (columns.length === 0) {
    const existing = await findQuestion(id);
    return requireRow(existing, 'Could not update the question.');
  }
  values.push(id);
  const row = await queryOne<QuestionRow>(
    `update public.questions set ${columns.join(', ')}
      where id = $${values.length}
      returning ${QUESTION_COLUMNS}`,
    values,
    'Could not update the question.',
  );
  return toQuestion(requireRow(row, 'Could not update the question.'));
}

export async function findQuestion(id: Id): Promise<CatalogQuestion | null> {
  const row = await queryOne<QuestionRow>(
    `select ${QUESTION_COLUMNS} from public.questions where id = $1`,
    [id],
    'Could not load the question.',
  );
  return row ? toQuestion(row) : null;
}

export async function deleteQuestion(id: Id): Promise<void> {
  await execute(
    'delete from public.questions where id = $1',
    [id],
    'Could not delete the question.',
  );
}
