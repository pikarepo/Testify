import type { JobSpec } from 'agent-protocol';
import { StudyContentPayloadSchema } from 'agent-protocol';
import { canonicalTextKey, catalogImportDto } from 'app-shared';

/**
 * THE trusted gate. Agent output is untrusted input: nothing reaches the
 * catalog (or a review queue) until this module accepts it.
 *
 * The schema is the same one `scripts/build-catalog-bank.ts` validated against,
 * so agent-built JSON and human-built JSON are held to identical rules; the
 * semantic checks below cover what a schema cannot express.
 */

export interface QuestionsVerifyOptions {
  structure?: JobSpec['structure'];
  minQuestions: number;
  maxQuestions: number;
}

export interface VerifyOutcome {
  accepted: boolean;
  issues: string[];
  /** Parsed payload, present only when the schema parsed successfully. */
  payload?: unknown;
  questionCount: number;
}

const MAX_ISSUES = 100;

function invalid(message: string): VerifyOutcome {
  return { accepted: false, issues: [message], questionCount: 0 };
}

export function verifyQuestionsPayload(
  text: string,
  options: QuestionsVerifyOptions,
): VerifyOutcome {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return invalid('Payload is not valid JSON.');
  }

  const parsed = catalogImportDto.safeParse(json);
  if (!parsed.success) {
    return {
      accepted: false,
      issues: parsed.error.issues
        .slice(0, MAX_ISSUES)
        .map((issue) => `${issue.path.join('.') || 'payload'}: ${issue.message}`),
      questionCount: 0,
    };
  }

  const payload = parsed.data;
  const issues: string[] = [];
  const questions = payload.chapters.flatMap((chapter) =>
    chapter.topics.flatMap((topic) => topic.questions),
  );

  if (questions.length < options.minQuestions) {
    issues.push(
      `Expected at least ${options.minQuestions} question(s), received ${questions.length}.`,
    );
  }
  if (questions.length > options.maxQuestions) {
    issues.push(
      `Expected at most ${options.maxQuestions} question(s), received ${questions.length}.`,
    );
  }

  const seen = new Set<string>();
  for (const question of questions) {
    const key = canonicalTextKey(question.prompt);
    if (seen.has(key)) {
      issues.push(`Duplicate prompt: "${question.prompt.slice(0, 80)}"`);
      if (issues.length >= MAX_ISSUES) break;
    }
    seen.add(key);
  }

  const structure = options.structure;
  if (structure) {
    const pinned = new Map<string, Set<string>>();
    for (const chapter of structure.chapters) {
      pinned.set(
        canonicalTextKey(chapter.title),
        new Set(chapter.topics.map((topic) => canonicalTextKey(topic.title))),
      );
    }
    for (const chapter of payload.chapters) {
      const pinnedTopics = pinned.get(canonicalTextKey(chapter.title));
      if (!pinnedTopics) {
        issues.push(`Chapter "${chapter.title}" is not part of this job's structure.`);
        continue;
      }
      for (const topic of chapter.topics) {
        if (!pinnedTopics.has(canonicalTextKey(topic.title))) {
          issues.push(`Topic "${topic.title}" is not part of chapter "${chapter.title}".`);
        }
      }
    }
  }

  return {
    accepted: issues.length === 0,
    issues: issues.slice(0, MAX_ISSUES),
    payload,
    questionCount: questions.length,
  };
}

export interface StudyVerifyOptions {
  /**
   * The catalog stores link/note bodies in a 2000-char column, so longer note
   * bodies are rejected with an explicit instruction instead of being truncated.
   */
  maxBodyChars?: number;
}

export function verifyStudyContentPayload(
  text: string,
  options: StudyVerifyOptions = {},
): VerifyOutcome {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return invalid('Payload is not valid JSON.');
  }

  const parsed = StudyContentPayloadSchema.safeParse(json);
  if (!parsed.success) {
    return {
      accepted: false,
      issues: parsed.error.issues
        .slice(0, MAX_ISSUES)
        .map((issue) => `${issue.path.join('.') || 'payload'}: ${issue.message}`),
      questionCount: 0,
    };
  }

  const maxBody = options.maxBodyChars ?? 2000;
  const issues: string[] = [];
  for (const [index, item] of parsed.data.items.entries()) {
    if (item.kind === 'link' && !item.url) {
      issues.push(`items.${index}.url: link items need a url.`);
    }
    if (item.kind === 'note' && !item.body) {
      issues.push(`items.${index}.body: note items need a body.`);
    }
    const body = item.kind === 'note' ? item.body : item.url;
    if (body && body.length > maxBody) {
      issues.push(
        `items.${index}.${item.kind === 'note' ? 'body' : 'url'}: must be ${maxBody} characters or fewer, got ${body.length}.`,
      );
    }
    if (!item.title.trim()) issues.push(`items.${index}.title: is required.`);
  }

  const titles = new Set<string>();
  for (const item of parsed.data.items) {
    const key = canonicalTextKey(item.title);
    if (titles.has(key)) issues.push(`Duplicate study-content title: "${item.title}".`);
    titles.add(key);
  }

  return {
    accepted: issues.length === 0,
    issues: issues.slice(0, MAX_ISSUES),
    payload: parsed.data,
    questionCount: 0,
  };
}
