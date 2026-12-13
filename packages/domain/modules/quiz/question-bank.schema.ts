import type { bankCategoryType, bankQuestionType, questionBankType } from 'app-shared';
import { bankCategoryDto, bankQuestionDto, questionBankDto } from 'app-shared';

/**
 * The shared question bank DTOs are the one home for these rules.
 * This file only keeps the old domain names so callers do not change.
 */
export const BankCategorySchema = bankCategoryDto;
export const BankQuestionSchema = bankQuestionDto;
export const QuestionBankSchema = questionBankDto;

export type BankCategory = bankCategoryType;
export type BankQuestion = bankQuestionType;
export type QuestionBank = questionBankType;
