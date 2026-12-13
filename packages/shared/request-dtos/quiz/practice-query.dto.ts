import { z } from 'zod';
import { defaultQuestionCountSchema, optionalCsvListSchema, optionalIdSchema } from '../../dtos';
import { uniqueCsvList } from '../../lib/validations';
import { questionKindsCsvSchema, questionTypesCsvSchema } from '../catalog';
import { defaultDifficultyModeSchema, optionalQuestionTypeSchema } from '../literals.dto';

export const practiceQueryDto = z.object({
  count: defaultQuestionCountSchema,
  categories: optionalCsvListSchema.refine(uniqueCsvList, 'categories must be unique'),
  subjectId: optionalIdSchema,
  chapterId: optionalIdSchema,
  topicIds: optionalCsvListSchema.refine(uniqueCsvList, 'topicIds must be unique'),
  midtermId: optionalIdSchema,
  questionKinds: questionKindsCsvSchema.refine(uniqueCsvList, 'questionKinds must be unique'),
  types: questionTypesCsvSchema.refine(uniqueCsvList, 'types must be unique'),
  type: optionalQuestionTypeSchema,
  difficultyMode: defaultDifficultyModeSchema,
});

export type practiceQueryType = z.infer<typeof practiceQueryDto>;
