import { z } from 'zod';
import { optionalDateTimeSchema } from '../../dtos';

import { uniqueArrayBy } from '../../lib/validations';
import { submittedAnswerDto } from './submitted-answer.dto';

export const saveProgressDto = z.object({
  answers: z
    .array(submittedAnswerDto)
    .max(200)
    .refine((answers) => uniqueArrayBy(answers, (answer) => answer.questionId), {
      message: 'answers must be unique by questionId',
    }),
  savedAt: optionalDateTimeSchema,
  /** 0-based position of the question being answered, so another device
   *  resumes exactly where this one left off. */
  currentIndex: z.number().int().min(0).max(10_000).optional(),
});

export type saveProgressType = z.infer<typeof saveProgressDto>;
