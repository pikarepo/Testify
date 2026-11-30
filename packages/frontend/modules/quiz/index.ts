export * from './quiz.hook';
export * from './quiz.service';
export * from './quiz-filters';

// Explicit contract exports keep the quiz hooks/types discoverable from the module root.
export {
  QUIZ_QUERY_KEY,
  useBankStats,
  usePractice,
  useQuizBlueprint,
  useStartPractice,
} from './quiz.hook';
export type {
  BankStats,
  PracticeInput,
  PracticeQuestion,
  PracticeResult,
  QuizBlueprint,
  QuizBlueprintFilters,
  QuizBlueprintScope,
  QuizChapterOption,
  QuizSubjectOption,
} from './quiz.service';
export type { QuestionTypeFilter } from './quiz-filters';
