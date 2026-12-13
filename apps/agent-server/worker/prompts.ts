import type { JobSpec } from '../../../packages/agent-protocol';

export const QUESTION_INSTRUCTIONS = `You write multiple-choice questions for a study platform.
Return ONLY tab-separated lines, one question per line, with exactly 9 tab-separated fields:
prompt, correct option, wrong option 1, wrong option 2, wrong option 3, correct index (0-3), concept, difficulty (E|M|D), type (C|S|A|N)
Start each chapter with "@chapter<TAB>title<TAB>weight" and each topic with
"@topic<TAB>title<TAB>weight". Use ONLY the chapter and topic titles given in the task,
verbatim. Never repeat a prompt. Do not wrap the output in code fences.`;

export const STUDY_INSTRUCTIONS = `You write short study content items for a study platform.
Return ONLY JSON of the shape {"items":[{"title":"...","kind":"note","body":"..."}]}
or {"items":[{"title":"...","kind":"link","url":"https://..."}]}. No prose, no code fences.
Keep note bodies under 1800 characters.`;

/**
 * Prompt construction runs in the untrusted worker. Provider keys do not: the
 * worker asks the supervisor to complete these messages.
 */
export function buildMessages(job: JobSpec, feedback: string[]): { system: string; user: string } {
  const system = job.kind === 'questions' ? QUESTION_INSTRUCTIONS : STUDY_INSTRUCTIONS;

  const user = [
    `Subject: ${job.subject}`,
    `Job kind: ${job.kind}`,
    job.structure ? `Structure:\n${JSON.stringify(job.structure, null, 2)}` : '',
    job.sourceText ? `Source material:\n${job.sourceText.slice(0, 120_000)}` : '',
    `Instructions:\n${job.prompt}`,
    feedback.length > 0
      ? `The previous attempt was rejected. Fix these issues:\n- ${feedback.join('\n- ')}`
      : '',
  ]
    .filter(Boolean)
    .join('\n\n');

  return { system, user };
}
