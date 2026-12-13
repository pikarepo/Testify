import type { dateTimeType, Id, nameType, titleType, urlInputType } from '../../dtos';
import type { PaperSubmissionStatus } from '../../literals';

export interface PaperSubmissionPage {
  id: Id;
  submissionId: Id;
  storagePath: string;
  mimeType: string;
  sizeBytes: number;
  pageIndex: number;
  annotations: PaperAnnotations;
  annotatedAt: dateTimeType | null;
  createdAt: dateTimeType;

  url: urlInputType | null;
}

export interface PaperSubmission {
  id: Id;
  assignmentId: Id;
  studentId: Id;
  status: PaperSubmissionStatus;
  submittedAt: dateTimeType | null;
  createdAt: dateTimeType;
  updatedAt: dateTimeType;
  pages: PaperSubmissionPage[];

  fileName?: titleType;
  fileMimeType?: string | null;
  fileSizeBytes?: number | null;

  fileUrl?: urlInputType | null;

  studentName?: nameType;
  studentEmail?: string;
  pageCount?: number;
}

export interface PaperStroke {
  color: string;
  width: number;
  points: { x: number; y: number }[];
}

export interface PaperAnnotations {
  strokes: PaperStroke[];
}
