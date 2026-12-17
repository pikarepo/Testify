import type { Id, PaperAnnotations } from 'app-shared';
import { query, queryOne, transaction } from '../../../lib/db';

export interface SubmissionRow {
  id: Id;
  assignment_id: string;
  student_id: string;
  status: 'draft' | 'submitted';
  submitted_at: Date | string | null;
  created_at: Date | string;
  updated_at: Date | string;
  student_name?: string;
  student_email?: string;
  page_count?: number;
  file_path?: string | null;
  file_name?: string | null;
  file_mime_type?: string | null;
  file_size_bytes?: number | null;
}

export interface SubmissionPageRow {
  id: Id;
  submission_id: string;
  storage_path: string;
  mime_type: string;
  size_bytes: number;
  page_index: number;
  annotations: PaperAnnotations;
  annotated_at: Date | string | null;
  created_at: Date | string;
}

const SELECT_SUBMISSION = `
  select s.id, s.assignment_id, s.student_id, s.status, s.submitted_at,
         s.created_at, s.updated_at, s.file_path, s.file_name,
         s.file_mime_type, s.file_size_bytes
  from public.assignment_submissions s`;

const SELECT_PAGE = `
  select p.id, p.submission_id, p.storage_path, p.mime_type, p.size_bytes,
         p.page_index, p.annotations, p.annotated_at, p.created_at
  from public.assignment_submission_pages p`;

export class SubmissionRepository {
  async assignmentExists(assignmentId: Id): Promise<boolean> {
    const row = await queryOne<{ id: Id }>(
      'select id from public.quiz_assignments where id = $1',
      [assignmentId],
      'Could not load the quiz assignment.',
    );
    return Boolean(row);
  }

  async findForStudent(assignmentId: Id, studentId: Id): Promise<SubmissionRow | null> {
    return queryOne<SubmissionRow>(
      `${SELECT_SUBMISSION} where s.assignment_id = $1 and s.student_id = $2`,
      [assignmentId, studentId],
      'Could not load your paper submission.',
    );
  }

  async findById(id: Id): Promise<SubmissionRow | null> {
    return queryOne<SubmissionRow>(
      `${SELECT_SUBMISSION} where s.id = $1`,
      [id],
      'Could not load the paper submission.',
    );
  }

  /** Creates the draft row on first use; later calls only bump updated_at. */
  async ensure(assignmentId: Id, studentId: Id): Promise<SubmissionRow> {
    const row = await queryOne<SubmissionRow>(
      `insert into public.assignment_submissions (assignment_id, student_id)
       values ($1, $2)
       on conflict (assignment_id, student_id)
       do update set updated_at = now()
       returning id, assignment_id, student_id, status, submitted_at, created_at, updated_at,
                 file_path, file_name, file_mime_type, file_size_bytes`,
      [assignmentId, studentId],
      'Could not start your paper submission.',
    );
    if (!row) throw new Error('The paper submission row could not be created.');
    return row;
  }

  async pages(submissionId: Id): Promise<SubmissionPageRow[]> {
    return query<SubmissionPageRow>(
      `${SELECT_PAGE} where p.submission_id = $1 order by p.page_index asc, p.created_at asc`,
      [submissionId],
      'Could not load the submission pages.',
    );
  }

  async addPage(input: {
    submissionId: Id;
    storagePath: string;
    mimeType: string;
    sizeBytes: number;
  }): Promise<SubmissionPageRow> {
    const row = await queryOne<SubmissionPageRow>(
      `insert into public.assignment_submission_pages
         (submission_id, storage_path, mime_type, size_bytes, page_index)
       select $1, $2, $3, $4, coalesce(max(p.page_index), -1) + 1
       from public.assignment_submission_pages p
       where p.submission_id = $1
       returning id, submission_id, storage_path, mime_type, size_bytes,
                 page_index, annotations, annotated_at, created_at`,
      [input.submissionId, input.storagePath, input.mimeType, input.sizeBytes],
      'Could not save the uploaded page.',
    );
    if (!row) throw new Error('The uploaded page could not be saved.');
    return row;
  }

  async findPage(
    pageId: Id,
  ): Promise<(SubmissionPageRow & { assignmentId: Id; studentId: Id; status: string }) | null> {
    return queryOne<SubmissionPageRow & { assignmentId: Id; studentId: Id; status: string }>(
      `select p.id, p.submission_id, p.storage_path, p.mime_type, p.size_bytes,
              p.page_index, p.annotations, p.annotated_at, p.created_at,
              s.assignment_id as "assignmentId", s.student_id as "studentId", s.status
       from public.assignment_submission_pages p
       join public.assignment_submissions s on s.id = p.submission_id
       where p.id = $1`,
      [pageId],
      'Could not load the uploaded page.',
    );
  }

  async deletePage(pageId: Id): Promise<string | null> {
    const row = await queryOne<{ storage_path: string }>(
      `delete from public.assignment_submission_pages where id = $1 returning storage_path`,
      [pageId],
      'Could not remove the uploaded page.',
    );
    return row?.storage_path ?? null;
  }

  async setAnnotations(
    pageId: Id,
    annotations: PaperAnnotations,
    annotatedBy: string,
  ): Promise<SubmissionPageRow | null> {
    return queryOne<SubmissionPageRow>(
      `update public.assignment_submission_pages
       set annotations = $2::jsonb, annotated_by = $3, annotated_at = now()
       where id = $1
       returning id, submission_id, storage_path, mime_type, size_bytes,
                 page_index, annotations, annotated_at, created_at`,
      [pageId, JSON.stringify(annotations), annotatedBy],
      'Could not save the annotations.',
    );
  }

  async setFile(
    submissionId: Id,
    input: { filePath: string; fileName: string; mimeType: string; sizeBytes: number },
  ): Promise<SubmissionRow | null> {
    return queryOne<SubmissionRow>(
      `update public.assignment_submissions
       set file_path = $2, file_name = $3, file_mime_type = $4, file_size_bytes = $5,
           updated_at = now()
       where id = $1
       returning id, assignment_id, student_id, status, submitted_at, created_at, updated_at,
                 file_path, file_name, file_mime_type, file_size_bytes`,
      [submissionId, input.filePath, input.fileName, input.mimeType, input.sizeBytes],
      'Could not save your file.',
    );
  }

  async clearFile(submissionId: Id): Promise<string | null> {
    const row = await queryOne<{ file_path: string | null }>(
      `update public.assignment_submissions
       set file_path = null, file_name = '', file_mime_type = null, file_size_bytes = null,
           updated_at = now()
       where id = $1
       returning file_path`,
      [submissionId],
      'Could not remove your file.',
    );
    return row?.file_path ?? null;
  }

  async markSubmitted(submissionId: Id): Promise<SubmissionRow | null> {
    return queryOne<SubmissionRow>(
      `update public.assignment_submissions
       set status = 'submitted', submitted_at = now(), updated_at = now()
       where id = $1
       returning id, assignment_id, student_id, status, submitted_at, created_at, updated_at,
                 file_path, file_name, file_mime_type, file_size_bytes`,
      [submissionId],
      'Could not submit your paper.',
    );
  }

  /**
   * Removes the submission row (pages cascade) and returns every stored file
   * path so the caller can delete the files after the commit.
   */
  async deleteSubmission(id: Id): Promise<string[] | null> {
    return transaction(async (client) => {
      const submissionResult = await client.query<{ file_path: string | null }>(
        `select file_path from public.assignment_submissions where id = $1 for update`,
        [id],
      );
      const submission = submissionResult.rows[0];
      if (!submission) return null;
      const pageResult = await client.query<{ storage_path: string }>(
        `select storage_path from public.assignment_submission_pages where submission_id = $1`,
        [id],
      );
      await client.query('delete from public.assignment_submissions where id = $1', [id]);
      const paths: string[] = [];
      if (submission.file_path) paths.push(submission.file_path);
      for (const row of pageResult.rows) paths.push(row.storage_path);
      return paths;
    }, 'Could not delete the submission.');
  }

  async listByAssignment(assignmentId: Id): Promise<SubmissionRow[]> {
    return query<SubmissionRow>(
      `select s.id, s.assignment_id, s.student_id, s.status, s.submitted_at,
              s.created_at, s.updated_at, s.file_path, s.file_name,
              s.file_mime_type, s.file_size_bytes,
              coalesce(p.full_name, '') as student_name,
              coalesce(p.email, '') as student_email,
              (select count(*)::int from public.assignment_submission_pages page
                where page.submission_id = s.id) as page_count
       from public.assignment_submissions s
       left join public.profiles p on p.id = s.student_id
       where s.assignment_id = $1
       order by s.submitted_at desc nulls last, s.updated_at desc`,
      [assignmentId],
      'Could not load the paper submissions.',
    );
  }
}
