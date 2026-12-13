import { z } from 'zod';
import { uniqueArray } from '../lib/validations/array';
import {
  ASSIGNMENT_TYPES,
  ATTEMPT_STATUSES,
  CONTENT_LINK_KINDS,
  DIFFICULTY_LEVELS,
  DIFFICULTY_MODES,
  GRADING_STATUSES,
  QUESTION_KINDS,
  QUESTION_TYPES,
} from '../literals';

export const QuestionKindSchema = z.enum(QUESTION_KINDS);
export type QuestionKindValue = z.infer<typeof QuestionKindSchema>;

export const QuestionTypeSchema = z.enum(QUESTION_TYPES);
export type QuestionTypeValue = z.infer<typeof QuestionTypeSchema>;

export const DifficultyLevelSchema = z.enum(DIFFICULTY_LEVELS);
export type DifficultyLevelValue = z.infer<typeof DifficultyLevelSchema>;

export const DifficultyModeSchema = z.enum(DIFFICULTY_MODES);
export type DifficultyModeValue = z.infer<typeof DifficultyModeSchema>;

export const GradingStatusSchema = z.enum(GRADING_STATUSES);
export type GradingStatusValue = z.infer<typeof GradingStatusSchema>;

export const attemptStatusSchema = z.enum(ATTEMPT_STATUSES);
export type attemptStatusValue = z.infer<typeof attemptStatusSchema>;

export const assignmentTypeSchema = z.enum(ASSIGNMENT_TYPES);
export type assignmentTypeValue = z.infer<typeof assignmentTypeSchema>;

export const contentLinkKindSchema = z.enum(CONTENT_LINK_KINDS);
export type contentLinkKindValue = z.infer<typeof contentLinkKindSchema>;

const uniqueList = <T extends z.ZodType>(schema: T, max: number, message: string) =>
  z
    .array(schema)
    .max(max)
    .refine((items) => uniqueArray(items), message)
    .optional();

export const questionTypesCsvSchema = z.string().max(80).optional();

export const questionKindsCsvSchema = z.string().max(80).optional();

export const questionKindsSchema = uniqueList(
  QuestionKindSchema,
  3,
  'questionKinds must be unique',
);

export const questionTypesSchema = uniqueList(QuestionTypeSchema, 5, 'types must be unique');

export type questionTypesCsvValue = z.infer<typeof questionTypesCsvSchema>;
export type questionKindsCsvValue = z.infer<typeof questionKindsCsvSchema>;
export type questionKindsValue = z.infer<typeof questionKindsSchema>;
export type questionTypesValue = z.infer<typeof questionTypesSchema>;

export const optionalQuestionKindSchema = QuestionKindSchema.optional();
export const optionalQuestionTypeSchema = QuestionTypeSchema.optional();
export const optionalDifficultyLevelSchema = DifficultyLevelSchema.optional();
export const optionalDifficultyModeSchema = DifficultyModeSchema.optional();
export const optionalAttemptStatusSchema = attemptStatusSchema.optional();
export const optionalAssignmentTypeSchema = assignmentTypeSchema.optional();
export const defaultQuestionKindSchema = QuestionKindSchema.default('mcq');
export const defaultQuestionTypeSchema = QuestionTypeSchema.default('conceptual');
export const defaultDifficultyLevelSchema = DifficultyLevelSchema.default('moderate');
export const defaultDifficultyModeSchema = DifficultyModeSchema.default('mixed');

export type optionalQuestionKindType = z.infer<typeof optionalQuestionKindSchema>;
export type optionalQuestionTypeType = z.infer<typeof optionalQuestionTypeSchema>;
export type optionalDifficultyLevelType = z.infer<typeof optionalDifficultyLevelSchema>;
export type optionalDifficultyModeType = z.infer<typeof optionalDifficultyModeSchema>;
export type optionalAttemptStatusType = z.infer<typeof optionalAttemptStatusSchema>;
export type optionalAssignmentTypeType = z.infer<typeof optionalAssignmentTypeSchema>;
export type defaultQuestionKindType = z.infer<typeof defaultQuestionKindSchema>;
export type defaultQuestionTypeType = z.infer<typeof defaultQuestionTypeSchema>;
export type defaultDifficultyLevelType = z.infer<typeof defaultDifficultyLevelSchema>;
export type defaultDifficultyModeType = z.infer<typeof defaultDifficultyModeSchema>;
