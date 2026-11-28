export const DIFFICULTIES = ['easy', 'moderate', 'difficult'] as const;
export type Difficulty = (typeof DIFFICULTIES)[number];

export const QUESTION_TYPES = ['conceptual', 'scenario', 'application', 'analytical'] as const;
export type QuestionType = (typeof QUESTION_TYPES)[number];

export interface CategorySnapshot {
  id: string;
  name: string;
  description: string;
  weightPercent: number;
  sortOrder: number;
}

export interface QuestionSnapshot {
  id: string;
  /** Topic id in the catalog bank; category id in the legacy file bank. */
  categoryId: string;
  subjectId?: string;
  chapterId?: string;
  topicId?: string;
  concept: string;
  difficulty: Difficulty;
  type: QuestionType;
  prompt: string;
  options: string[];
  correctOption: number;
  /** Optional admin-uploaded media served from private Supabase Storage. */
  imageUrl?: string | null;
  attachmentUrl?: string | null;
  attachmentTitle?: string | null;
}

export interface QuestionFilter {
  categoryIds?: string[];
  difficulties?: Difficulty[];
}

export interface CategoryBlueprint extends CategorySnapshot {
  questionCount: number;
}
