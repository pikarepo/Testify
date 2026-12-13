import type { conceptType, dateTimeType, Id, nameType } from '../../dtos';

export interface SubjectProgress {
  subjectId: Id;
  subjectName: nameType;
  attempts: number;
  questions: number;
  correct: number;
  accuracy: number;
  lastAttemptAt: dateTimeType | null;
  weakestConcept: conceptType | null;
}

export interface MidtermProgress {
  midtermId: Id;
  midtermName: nameType;
  position: number;
  isActive: boolean;
  current: boolean;
  subjects: SubjectProgress[];
  attempts: number;
  accuracy: number;
}

export interface StudentProgress {
  readonly currentSemesterId: Id | null;
  readonly currentSemesterName: nameType | null;
  currentMidtermId: Id | null;
  currentMidtermName: nameType | null;
  midterms: MidtermProgress[];
  subjects: SubjectProgress[];
  totals: {
    attempts: number;
    questions: number;
    accuracy: number;
  };
}
