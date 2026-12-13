import type { z } from 'zod';

import type { QuestionKindValue } from '../../request-dtos/literals.dto';
import { canonicalTextKey } from '../text';
import { uniqueArrayBy, validateArrayLimits } from './array';
import { validateNonEmptyString } from './string';

export function normalizeOptionKey(value: unknown): string {
  const text = canonicalTextKey(value);
  if (/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(text)) {
    const numeric = Number(text);
    if (Number.isFinite(numeric)) return `number:${numeric}`;
  }
  return `text:${text}`;
}

export function refineUniqueOptions(
  input: { options?: string[] | null },
  ctx: z.core.$RefinementCtx,
): void {
  if (!Array.isArray(input.options)) return;
  const stringOptions = input.options.filter(
    (option): option is string => typeof option === 'string',
  );
  if (!uniqueArrayBy(stringOptions, normalizeOptionKey)) {
    ctx.addIssue({
      code: 'custom',
      path: ['options'],
      message:
        'Options must be unique after trimming, collapsing whitespace, case-folding and numeric normalization (e.g. "5" and "5.0").',
    });
  }
}

export type QuestionShapeInput = {
  questionKind?: QuestionKindValue | null;
  options?: string[] | null;
  correctOption?: number | null;
  expectedAnswer?: string | null;
};

export function refineQuestion(
  input: QuestionShapeInput,
  ctx: z.core.$RefinementCtx,
  requireAll: boolean,
): void {
  const kind = input.questionKind;
  const options = Array.isArray(input.options) ? input.options : null;
  if (options) refineUniqueOptions({ options }, ctx);

  if (
    typeof input.correctOption === 'number' &&
    (!Number.isInteger(input.correctOption) || input.correctOption < 0 || input.correctOption > 3)
  ) {
    ctx.addIssue({
      code: 'custom',
      path: ['correctOption'],
      message: 'correctOption must be between 0 and 3 or null.',
    });
  }

  if (kind === 'mcq' || (kind === undefined && requireAll)) {
    if (
      (requireAll || options !== null) &&
      !validateArrayLimits(options ?? [], { min: 4, max: 4 })
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['options'],
        message: 'MCQ questions need exactly 4 options.',
      });
    }
    const correctOption = input.correctOption;
    if (
      (requireAll || correctOption !== undefined) &&
      (correctOption === undefined ||
        correctOption === null ||
        correctOption < 0 ||
        correctOption > 3)
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['correctOption'],
        message: 'MCQ questions need a correctOption between 0 and 3.',
      });
    }
    return;
  }

  if (kind !== undefined) {
    if (options && !validateArrayLimits(options, { max: 0 })) {
      ctx.addIssue({
        code: 'custom',
        path: ['options'],
        message: 'Short/long answer questions cannot have options.',
      });
    }
    if (input.correctOption != null) {
      ctx.addIssue({
        code: 'custom',
        path: ['correctOption'],
        message: 'Short/long answer questions must set correctOption to null.',
      });
    }
    const expectedAnswer = input.expectedAnswer;
    if ((requireAll || expectedAnswer !== undefined) && !validateNonEmptyString(expectedAnswer)) {
      ctx.addIssue({
        code: 'custom',
        path: ['expectedAnswer'],
        message: 'Short/long answer questions need a non-empty expectedAnswer.',
      });
    }
  }
}
