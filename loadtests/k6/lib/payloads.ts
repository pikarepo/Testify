/**
 * Request bodies for the graded-attempt flow, mirroring what the web client
 * sends (packages/frontend/modules/attempt/attempt.service.ts).
 */

export interface StartedQuestion {
  id: string;
  questionKind?: string;
  options?: string[];
}

export interface StartedAttempt {
  id: string;
  questionCount?: number;
  questions: StartedQuestion[];
}

export interface SubmittedAnswer {
  questionId: string;
  selectedOption: number | null;
  answerText?: string;
  timeSpentSeconds: number;
}

const TEXT_ANSWER_KINDS = ['short_answer', 'long_answer'];

/**
 * Build answers from the questions the server actually returned. Written
 * answers use `answerText`; MCQ uses `selectedOption`. Sending the wrong
 * channel for a question kind is valid for the DTO but would not exercise
 * grading realistically.
 */
export function answersFromAttempt(
  attempt: StartedAttempt | null,
  ratio?: number,
): SubmittedAnswer[] {
  const questions = attempt?.questions ?? [];
  const answerRatio = typeof ratio === 'number' ? ratio : 0.6;
  const count = Math.max(0, Math.min(questions.length, Math.round(questions.length * answerRatio)));

  return questions.slice(0, count).map((question, index) => {
    const kind = String(question.questionKind || 'mcq').toLowerCase();

    if (TEXT_ANSWER_KINDS.includes(kind)) {
      return {
        questionId: question.id,
        selectedOption: null,
        answerText: `Load-test written answer ${index + 1}`,
        timeSpentSeconds: 2,
      };
    }

    const options = Array.isArray(question.options) ? question.options.length : 4;
    const maxOption = Math.min(options > 0 ? options : 1, 4) - 1;

    return {
      questionId: question.id,
      selectedOption: maxOption >= 0 ? index % (maxOption + 1) : 0,
      timeSpentSeconds: 2,
    };
  });
}

export function startAttemptBody(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    questionCount: Number(__ENV.QUESTIONS || 5),
    difficultyMode: 'mixed',
    ...overrides,
  };
}
