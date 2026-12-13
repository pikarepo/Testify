import { z } from 'zod';
import {
  defaultTimeSpentSchema,
  nullableDefaultOptionIndexSchema,
  optionalAnswerTextSchema,
  stringIdSchema,
} from '../../dtos';
import { validateMutuallyExclusive } from '../../lib/validations';

export const submittedAnswerDto = z
  .object({
    questionId: stringIdSchema,
    selectedOption: nullableDefaultOptionIndexSchema,
    answerText: optionalAnswerTextSchema,
    timeSpentSeconds: defaultTimeSpentSchema,
  })
  .refine(
    (answer) =>
      validateMutuallyExclusive(answer, ['selectedOption', 'answerText'], {
        isProvided: (value) =>
          typeof value === 'number' || (typeof value === 'string' && value.trim().length > 0),
      }),
    { path: ['answerText'], message: 'Provide either selectedOption or answerText, not both.' },
  );

export type submittedAnswerType = z.infer<typeof submittedAnswerDto>;
