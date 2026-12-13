import type {
  answerHintType,
  conceptType,
  descriptionType,
  expectedAnswerType,
  Id,
  nameType,
  optionsType,
  promptType,
  titleType,
  urlInputType,
} from 'app-shared';
import type { Difficulty, QuestionKind, QuestionType } from '../question-bank';

export interface CategoryReadModel {
  id: Id;
  name: nameType;
  description: descriptionType;
  weightPercent: number;
  sortOrder: number;
}

export interface QuestionReadModel {
  id: Id;
  categoryId: Id;
  subjectId?: Id;
  chapterId?: Id;
  topicId?: Id;
  concept: conceptType;
  difficulty: Difficulty;
  type: QuestionType;
  questionKind: QuestionKind;
  expectedAnswer?: expectedAnswerType | null;
  answerHint?: answerHintType | null;
  prompt: promptType;
  options: optionsType;
  correctOption: number;
  imageUrl?: urlInputType | null;
  attachmentUrl?: urlInputType | null;
  attachmentTitle?: titleType | null;
}
