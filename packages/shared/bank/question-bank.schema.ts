import { z } from 'zod';

import {
  DifficultyLevelSchema,
  QuestionKindSchema,
  QuestionTypeSchema,
} from '../request-dtos/catalog';

export const BankCategorySchema = z.object({
  id: z
    .string()
    .min(2)
    .max(80)
    .regex(/^[a-z0-9-]+$/, 'Category id must be a lowercase slug'),
  name: z.string().min(3).max(120),
  description: z.string().min(10).max(400),
  weightPercent: z.number().min(0).max(100),
  sortOrder: z.number().int().min(0),
});

export const BankQuestionSchema = z
  .object({
    id: z.string().regex(/^q\d{3}$/, 'Question id must look like q001'),
    categoryId: z.string().min(2).max(80),
    concept: z.string().min(3).max(80),
    difficulty: DifficultyLevelSchema,
    /** Question style; independent of the answer format below. */
    type: QuestionTypeSchema,
    /** Answer format; legacy entries default to `mcq`. */
    questionKind: QuestionKindSchema.default('mcq'),
    expectedAnswer: z.string().trim().max(2000).nullable().optional(),
    answerHint: z.string().trim().max(500).nullable().optional(),
    prompt: z.string().min(15).max(400),
    options: z.array(z.string().min(1).max(120)).max(4),
    correctOption: z.number().int().min(0).max(3).nullable(),
  })
  .superRefine((question, ctx) => {
    if (question.questionKind === 'mcq') {
      if (question.options.length !== 4) {
        ctx.addIssue({
          code: 'custom',
          path: ['options'],
          message: 'Every MCQ needs exactly 4 options.',
        });
      }
      if (question.correctOption === null) {
        ctx.addIssue({
          code: 'custom',
          path: ['correctOption'],
          message: 'Every MCQ needs a correctOption between 0 and 3.',
        });
      }
      return;
    }

    if (question.options.length > 0) {
      ctx.addIssue({
        code: 'custom',
        path: ['options'],
        message: 'Short/long answer questions cannot have options.',
      });
    }
    if (question.correctOption !== null) {
      ctx.addIssue({
        code: 'custom',
        path: ['correctOption'],
        message: 'Short/long answer questions must set correctOption to null.',
      });
    }
  });

export const QuestionBankSchema = z
  .object({
    version: z.string().min(1),
    subject: z.string().min(3),
    totalQuestions: z.number().int().positive(),
    categories: z.array(BankCategorySchema).min(1),
    questions: z.array(BankQuestionSchema).min(1),
  })
  .superRefine((bank, ctx) => {
    const categoryIds = new Set<string>();
    for (const category of bank.categories) {
      if (categoryIds.has(category.id)) {
        ctx.addIssue({
          code: 'custom',
          message: `Duplicate category id: ${category.id}`,
          path: ['categories'],
        });
      }
      categoryIds.add(category.id);
    }

    const weightSum = bank.categories.reduce((sum, category) => sum + category.weightPercent, 0);
    if (Math.abs(weightSum - 100) > 0.01) {
      ctx.addIssue({
        code: 'custom',
        message: `Category weights must sum to 100 (currently ${weightSum}).`,
        path: ['categories'],
      });
    }

    if (bank.questions.length !== bank.totalQuestions) {
      ctx.addIssue({
        code: 'custom',
        message: `totalQuestions is ${bank.totalQuestions} but ${bank.questions.length} questions are present.`,
        path: ['totalQuestions'],
      });
    }

    const questionIds = new Set<string>();
    const prompts = new Set<string>();
    for (const [index, question] of bank.questions.entries()) {
      if (questionIds.has(question.id)) {
        ctx.addIssue({
          code: 'custom',
          message: `Duplicate question id: ${question.id}`,
          path: ['questions', index],
        });
      }
      questionIds.add(question.id);

      if (!categoryIds.has(question.categoryId)) {
        ctx.addIssue({
          code: 'custom',
          message: `Unknown category: ${question.categoryId}`,
          path: ['questions', index, 'categoryId'],
        });
      }

      const normalisedPrompt = question.prompt.trim().toLowerCase();
      if (prompts.has(normalisedPrompt)) {
        ctx.addIssue({
          code: 'custom',
          message: `Duplicate prompt at ${question.id}`,
          path: ['questions', index, 'prompt'],
        });
      }
      prompts.add(normalisedPrompt);

      if (
        question.questionKind === 'mcq' &&
        new Set(question.options.map((option) => option.trim().toLowerCase())).size !== 4
      ) {
        ctx.addIssue({
          code: 'custom',
          message: 'Options must be distinct',
          path: ['questions', index, 'options'],
        });
      }
    }
  });

export type BankCategory = z.infer<typeof BankCategorySchema>;
export type BankQuestion = z.infer<typeof BankQuestionSchema>;
export type QuestionBank = z.infer<typeof QuestionBankSchema>;
