import { percentageSchema } from 'app-shared/dtos/percentage-schema';
import { positiveQuantitySchema } from 'app-shared/dtos/positive-quantity-schema';
import { z } from 'zod';
import {
  conceptSchema,
  descriptionSchema,
  nameSchema,
  nullableOptionIndexSchema,
  optionalAnswerHintSchema,
  optionalExpectedAnswerSchema,
  optionsSchema,
  promptSchema,
  slugSchema,
} from '../../dtos';
import {
  findDuplicateIndexes,
  findInvalidIndexes,
  requireExistingReference,
  uniqueArrayBy,
  validateArrayLimits,
  validatePercentageTotal,
} from '../../lib/validations';
import { DifficultyLevelSchema, QuestionTypeSchema } from '../catalog';
import { defaultQuestionKindSchema } from '../literals.dto';

export const bankCategoryDto = z.object({
  id: slugSchema,
  name: nameSchema,
  description: descriptionSchema,
  weightPercent: percentageSchema,
  sortOrder: positiveQuantitySchema,
});

const bankQuestionBaseDto = z.object({
  id: z.string().regex(/^q\d{3}$/, 'Question id must look like q001'),
  categoryId: slugSchema,
  concept: conceptSchema,
  difficulty: DifficultyLevelSchema,
  type: QuestionTypeSchema,
  questionKind: defaultQuestionKindSchema,
  expectedAnswer: optionalExpectedAnswerSchema,
  answerHint: optionalAnswerHintSchema,
  prompt: promptSchema,
  options: optionsSchema,
  correctOption: nullableOptionIndexSchema,
});

const mcqKind = (q: z.infer<typeof bankQuestionBaseDto>) => q.questionKind === 'mcq';
const normalised = (text: string) => text.trim().toLowerCase();

export const bankQuestionDto = bankQuestionBaseDto
  .refine((q) => !mcqKind(q) || validateArrayLimits(q.options, { min: 4, max: 4 }), {
    path: ['options'],
    message: 'Every MCQ needs exactly 4 options.',
  })
  .refine((q) => !mcqKind(q) || q.correctOption !== null, {
    path: ['correctOption'],
    message: 'Every MCQ needs a correctOption between 0 and 3.',
  })
  .refine((q) => mcqKind(q) || validateArrayLimits(q.options, { max: 0 }), {
    path: ['options'],
    message: 'Short/long answer questions cannot have options.',
  })
  .refine((q) => mcqKind(q) || q.correctOption === null, {
    path: ['correctOption'],
    message: 'Short/long answer questions must set correctOption to null.',
  });

const bankBaseDto = z.object({
  version: z.string().min(1),
  subject: nameSchema,
  totalQuestions: positiveQuantitySchema,
  categories: z.array(bankCategoryDto).min(1),
  questions: z.array(bankQuestionDto).min(1),
});

type Bank = z.infer<typeof bankBaseDto>;

const mcqOptionsAreValid = (q: Bank['questions'][number]) =>
  !mcqKind(q) ||
  (validateArrayLimits(q.options, { min: 4, max: 4 }) &&
    uniqueArrayBy(q.options, (option) => normalised(option)));

export const questionBankDto = bankBaseDto
  .superRefine((bank, ctx) => {
    for (const index of findDuplicateIndexes(bank.categories, (c) => c.id)) {
      ctx.addIssue({
        code: 'custom',
        message: `Duplicate category id: ${bank.categories[index]?.id}`,
        path: ['categories'],
      });
    }
  })
  .superRefine((bank, ctx) => {
    if (!validatePercentageTotal(bank.categories.map((c) => c.weightPercent))) {
      const weightSum = bank.categories.reduce((sum, c) => sum + c.weightPercent, 0);
      ctx.addIssue({
        code: 'custom',
        message: `Category weights must sum to 100 (currently ${weightSum}).`,
        path: ['categories'],
      });
    }
  })
  .superRefine((bank, ctx) => {
    if (bank.questions.length !== bank.totalQuestions) {
      ctx.addIssue({
        code: 'custom',
        message: `totalQuestions is ${bank.totalQuestions} but ${bank.questions.length} questions are present.`,
        path: ['totalQuestions'],
      });
    }
  })
  .superRefine((bank, ctx) => {
    for (const index of findDuplicateIndexes(bank.questions, (q) => q.id)) {
      ctx.addIssue({
        code: 'custom',
        message: `Duplicate question id: ${bank.questions[index]?.id}`,
        path: ['questions', index],
      });
    }
  })
  .superRefine((bank, ctx) => {
    const categoryIds = new Set(bank.categories.map((c) => c.id));
    for (const index of findInvalidIndexes(bank.questions, (q) =>
      requireExistingReference(q.categoryId, categoryIds),
    )) {
      ctx.addIssue({
        code: 'custom',
        message: `Unknown category: ${bank.questions[index]?.categoryId}`,
        path: ['questions', index, 'categoryId'],
      });
    }
  })
  .superRefine((bank, ctx) => {
    for (const index of findDuplicateIndexes(bank.questions, (q) => normalised(q.prompt))) {
      ctx.addIssue({
        code: 'custom',
        message: `Duplicate prompt at ${bank.questions[index]?.id}`,
        path: ['questions', index, 'prompt'],
      });
    }
  })
  .superRefine((bank, ctx) => {
    for (const index of findInvalidIndexes(bank.questions, mcqOptionsAreValid)) {
      ctx.addIssue({
        code: 'custom',
        message: 'Options must be distinct',
        path: ['questions', index, 'options'],
      });
    }
  });

export type BankCategory = bankCategoryType;
export type BankQuestion = bankQuestionType;
export type QuestionBank = questionBankType;
export type bankCategoryType = z.infer<typeof bankCategoryDto>;
export type bankQuestionType = z.infer<typeof bankQuestionDto>;
export type questionBankType = z.infer<typeof questionBankDto>;
