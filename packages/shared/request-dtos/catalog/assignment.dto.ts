import { z } from 'zod';
import {
  booleanSchema,
  defaultQuestionCountSchema,
  idSchema,
  nullableDueAtSchema,
  nullableIdSchema,
  nullableOptionalMaxAttemptsSchema,
  optionalDescriptionSchema,
  optionalIdSchema,
  optionalPasswordSchema,
  questionCountSchema,
  titleSchema,
} from '../../dtos';
import { hasAtLeastOneField, validateUniqueReferences } from '../../lib/validations';
import {
  defaultDifficultyModeSchema,
  optionalAssignmentTypeSchema,
  optionalDifficultyModeSchema,
  questionKindsSchema,
  questionTypesSchema,
} from '../literals.dto';

export const quizAssignmentBaseDto = z.object({
  title: titleSchema,
  description: optionalDescriptionSchema,
  classId: idSchema,
  midtermId: nullableIdSchema,
  studentId: nullableIdSchema,
  subjectId: idSchema,
  chapterId: nullableIdSchema,
  topicIds: z.array(idSchema).max(30).refine(validateUniqueReferences, 'topicIds must be unique'),
  questionCount: questionCountSchema,
  questionKinds: questionKindsSchema,
  types: questionTypesSchema,
  difficultyMode: defaultDifficultyModeSchema,
  dueAt: nullableDueAtSchema,
  isActive: booleanSchema,
  isMarked: booleanSchema,
  targetAll: booleanSchema,
  studentIds: z
    .array(idSchema)
    .max(200)
    .refine(validateUniqueReferences, 'studentIds must be unique'),
  paperUploadEnabled: booleanSchema,
  assignmentType: optionalAssignmentTypeSchema,
  maxAttempts: nullableOptionalMaxAttemptsSchema,
  accessPassword: optionalPasswordSchema,
});

export const defaultAssignmentDescriptionSchema =
  quizAssignmentBaseDto.shape.description.default('');
export type defaultAssignmentDescriptionType = z.infer<typeof defaultAssignmentDescriptionSchema>;

export const defaultNullMidtermIdSchema = quizAssignmentBaseDto.shape.midtermId
  .optional()
  .default(null);
export type defaultNullMidtermIdType = z.infer<typeof defaultNullMidtermIdSchema>;

export const optionalStudentIdSchema = quizAssignmentBaseDto.shape.studentId.optional();
export type optionalStudentIdType = z.infer<typeof optionalStudentIdSchema>;

export const optionalChapterIdSchema = quizAssignmentBaseDto.shape.chapterId.optional();
export type optionalChapterIdType = z.infer<typeof optionalChapterIdSchema>;

export const defaultEmptyTopicIdsSchema = quizAssignmentBaseDto.shape.topicIds.default([]);
export type defaultEmptyTopicIdsType = z.infer<typeof defaultEmptyTopicIdsSchema>;

export const optionalDueAtSchema = quizAssignmentBaseDto.shape.dueAt.optional();
export type optionalDueAtType = z.infer<typeof optionalDueAtSchema>;

export const defaultTrueIsActiveSchema = quizAssignmentBaseDto.shape.isActive.default(true);
export type defaultTrueIsActiveType = z.infer<typeof defaultTrueIsActiveSchema>;

export const defaultTrueIsMarkedSchema = quizAssignmentBaseDto.shape.isMarked.default(true);
export type defaultTrueIsMarkedType = z.infer<typeof defaultTrueIsMarkedSchema>;

export const defaultTrueTargetAllSchema = quizAssignmentBaseDto.shape.targetAll.default(true);
export type defaultTrueTargetAllType = z.infer<typeof defaultTrueTargetAllSchema>;

export const defaultEmptyStudentIdsSchema = quizAssignmentBaseDto.shape.studentIds.default([]);
export type defaultEmptyStudentIdsType = z.infer<typeof defaultEmptyStudentIdsSchema>;

export const defaultFalsePaperUploadSchema =
  quizAssignmentBaseDto.shape.paperUploadEnabled.default(false);
export type defaultFalsePaperUploadType = z.infer<typeof defaultFalsePaperUploadSchema>;

export const defaultQuizAssignmentTypeSchema =
  quizAssignmentBaseDto.shape.assignmentType.default('quiz');
export type defaultQuizAssignmentTypeType = z.infer<typeof defaultQuizAssignmentTypeSchema>;

export const defaultNullMaxAttemptsSchema = quizAssignmentBaseDto.shape.maxAttempts.default(null);
export type defaultNullMaxAttemptsType = z.infer<typeof defaultNullMaxAttemptsSchema>;

export const quizAssignmentCreateDto = quizAssignmentBaseDto.extend({
  description: defaultAssignmentDescriptionSchema,
  midtermId: defaultNullMidtermIdSchema,
  studentId: optionalStudentIdSchema,
  chapterId: optionalChapterIdSchema,
  topicIds: defaultEmptyTopicIdsSchema,
  questionCount: defaultQuestionCountSchema,
  dueAt: optionalDueAtSchema,
  isActive: defaultTrueIsActiveSchema,
  isMarked: defaultTrueIsMarkedSchema,
  targetAll: defaultTrueTargetAllSchema,
  studentIds: defaultEmptyStudentIdsSchema,
  paperUploadEnabled: defaultFalsePaperUploadSchema,
  assignmentType: defaultQuizAssignmentTypeSchema,
  maxAttempts: defaultNullMaxAttemptsSchema,
});

export const quizAssignmentUpdateDto = quizAssignmentBaseDto
  .partial()
  .extend({ accessPassword: optionalPasswordSchema })
  .extend({ difficultyMode: optionalDifficultyModeSchema })
  .refine(hasAtLeastOneField, 'Provide at least one field to update');

export const verifyAssignmentPasswordDto = z.object({
  password: z.string().trim().min(1, 'Enter the assignment password.').max(200),
});

export const myAssignmentQueryDto = z.object({
  midtermId: optionalIdSchema,
});

export type quizAssignmentCreateType = z.infer<typeof quizAssignmentCreateDto>;
export type quizAssignmentUpdateType = z.infer<typeof quizAssignmentUpdateDto>;
export type quizAssignmentBaseType = z.infer<typeof quizAssignmentBaseDto>;
export type myAssignmentQueryType = z.infer<typeof myAssignmentQueryDto>;
export type verifyAssignmentPasswordType = z.infer<typeof verifyAssignmentPasswordDto>;
