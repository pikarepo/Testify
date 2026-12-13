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
});

export type saveProgressType = z.infer<typeof saveProgressDto>;
