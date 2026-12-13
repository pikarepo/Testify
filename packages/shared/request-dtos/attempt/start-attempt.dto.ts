import { z } from 'zod';
import {
  defaultQuestionCountSchema,
  optionalCategoryIdsSchema,
  optionalIdSchema,
  optionalPasswordSchema,
  optionalTopicIdsSchema,
} from '../../dtos';
import { validateUniqueReferences } from '../../lib/validations';
import { questionKindsSchema, questionTypesSchema } from '../catalog';
import { defaultDifficultyModeSchema } from '../literals.dto';

export const startAttemptDto = z.object({
  questionCount: defaultQuestionCountSchema,
  categoryIds: optionalCategoryIdsSchema.refine(
    (values) => values === undefined || validateUniqueReferences(values),
    'categoryIds must be unique',
  ),
  subjectId: optionalIdSchema,
  chapterId: optionalIdSchema,
  topicIds: optionalTopicIdsSchema.refine(
    (values) => values === undefined || validateUniqueReferences(values),
    'topicIds must be unique',
  ),
  questionKinds: questionKindsSchema,
  types: questionTypesSchema,
  difficultyMode: defaultDifficultyModeSchema,
  midtermId: optionalIdSchema,
  assignmentId: optionalIdSchema,
  quizId: optionalIdSchema,
  assignmentPassword: optionalPasswordSchema,
});

export type startAttemptType = z.infer<typeof startAttemptDto>;
