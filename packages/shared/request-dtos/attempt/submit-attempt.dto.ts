import { z } from 'zod';

import { uniqueArrayBy } from '../../lib/validations';
import { submittedAnswerDto } from './submitted-answer.dto';

export const submitAttemptDto = z.object({
  answers: z
    .array(submittedAnswerDto)
    .max(200)
    .refine((answers) => uniqueArrayBy(answers, (answer) => answer.questionId), {
      message: 'answers must be unique by questionId',
    }),
});

export type submitAttemptType = z.infer<typeof submitAttemptDto>;
