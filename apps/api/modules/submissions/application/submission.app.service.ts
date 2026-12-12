import type { ProfileSnapshot } from 'app-domain';
import type { PaperAnnotations, PaperSubmission, PaperSubmissionPage } from 'app-shared';
import { ForbiddenError, NotFoundError } from '../../../errors/app-error';
import type { CatalogAppService } from '../../catalog/application/catalog.app.service';
import { contentStorage } from '../../catalog/infrastructure/storage/local-content-storage';
import type {
  SubmissionPageRow,
  SubmissionRepository,
  SubmissionRow,
} from '../infrastructure/submission.repository';

/** A student has at most this many photographed pages per assignment. */
const MAX_PAGES = 30;

function iso(value: Date | string | null): string | null {
  return value === null ? null : new Date(value).toISOString();
}

/**
 * Non-MCQ paper submissions. Everything written here is student-owned; the
 * assignment rules (class, targeting, deadline, password) are resolved through
 * the catalog service so paper uploads cannot bypass them.
 */
export class SubmissionAppService {
  constructor(
    private readonly repository: SubmissionRepository,
    private readonly catalog: CatalogAppService,
  ) {}

  // ── Student ───────────────────────────────────────────────────────────────

  async getMine(assignmentId: string, profile: ProfileSnapshot): Promise<PaperSubmission | null> {
    await this.catalog.getAssignable(assignmentId, profile);
    const row = await this.repository.findForStudent(assignmentId, profile.id);
    return row ? this.serialize(row) : null;
  }

  async addPage(
    assignmentId: string,
    profile: ProfileSnapshot,
    file: File,
    password?: string,
  ): Promise<PaperSubmissionPage> {
    const assignment = await this.catalog.getAssignable(assignmentId, profile);
    if (!assignment.paperUploadEnabled) {
      throw new ForbiddenError('This assignment does not accept paper uploads.');
    }
    await this.catalog.verifyAssignmentPassword(assignment, password);

    const submission = await this.repository.ensure(assignmentId, profile.id);
    if (submission.status === 'submitted') {
      throw new ForbiddenError('This paper was already submitted and can no longer be changed.');
    }
    const existing = await this.repository.pages(submission.id);
    if (existing.length >= MAX_PAGES) {
      throw new ForbiddenError(`A paper can have at most ${MAX_PAGES} pages.`);
    }

    const uploaded = await contentStorage.uploadImage(`submissions/${profile.id}`, file);
    try {
      const page = await this.repository.addPage({
        submissionId: submission.id,
        storagePath: uploaded.path,
        mimeType: uploaded.mimeType,
        sizeBytes: uploaded.sizeBytes,
      });
      return this.toPage(page);
    } catch (error) {
      await contentStorage.remove(uploaded.path);
      throw error;
    }
  }

  async deletePage(assignmentId: string, pageId: string, profile: ProfileSnapshot): Promise<void> {
    const page = await this.repository.findPage(pageId);
    if (!page || page.assignmentId !== assignmentId || page.studentId !== profile.id) {
      throw new NotFoundError('That page is not part of your submission.');
    }
    if (page.status === 'submitted') {
      throw new ForbiddenError('This paper was already submitted and can no longer be changed.');
    }
    const path = await this.repository.deletePage(pageId);
    await contentStorage.remove(path);
  }

  async submit(
    assignmentId: string,
    profile: ProfileSnapshot,
    password?: string,
  ): Promise<PaperSubmission> {
    const assignment = await this.catalog.getAssignable(assignmentId, profile);
    if (!assignment.paperUploadEnabled) {
      throw new ForbiddenError('This assignment does not accept paper uploads.');
    }
    await this.catalog.verifyAssignmentPassword(assignment, password);
    const submission = await this.repository.findForStudent(assignmentId, profile.id);
    if (!submission) throw new NotFoundError('Upload at least one page before submitting.');
    if (submission.status === 'submitted') return this.serialize(submission);
    if ((await this.repository.pages(submission.id)).length === 0) {
      throw new NotFoundError('Upload at least one page before submitting.');
    }
    const updated = await this.repository.markSubmitted(submission.id);
    if (!updated) throw new NotFoundError('The submission no longer exists.');
    return this.serialize(updated);
  }

  // ── Admin ─────────────────────────────────────────────────────────────────

  async listForAssignment(assignmentId: string): Promise<PaperSubmission[]> {
    if (!(await this.repository.assignmentExists(assignmentId))) {
      throw new NotFoundError('Quiz assignment not found.');
    }
    const rows = await this.repository.listByAssignment(assignmentId);
    return rows.map((row) => ({
      ...this.serializeMetadata(row),
      pages: [],
      studentName: row.student_name ?? '',
      studentEmail: row.student_email ?? '',
    }));
  }

  async getForAdmin(submissionId: string): Promise<PaperSubmission> {
    const row = await this.repository.findById(submissionId);
    if (!row) throw new NotFoundError('Paper submission not found.');
    return this.serialize(row);
  }

  async saveAnnotations(
    pageId: string,
    annotations: PaperAnnotations,
    adminId: string,
  ): Promise<PaperSubmissionPage> {
    const page = await this.repository.findPage(pageId);
    if (!page) throw new NotFoundError('Submitted page not found.');
    const updated = await this.repository.setAnnotations(pageId, annotations, adminId);
    if (!updated) throw new NotFoundError('Submitted page not found.');
    return this.toPage(updated);
  }

  // ── Mapping ───────────────────────────────────────────────────────────────

  private serializeMetadata(row: SubmissionRow): Omit<PaperSubmission, 'pages'> {
    return {
      id: row.id,
      assignmentId: row.assignment_id,
      studentId: row.student_id,
      status: row.status,
      submittedAt: iso(row.submitted_at),
      createdAt: iso(row.created_at)!,
      updatedAt: iso(row.updated_at)!,
      ...(row.page_count === undefined ? {} : { pageCount: row.page_count }),
    };
  }

  private async serialize(row: SubmissionRow): Promise<PaperSubmission> {
    const pages = await this.repository.pages(row.id);
    return {
      ...this.serializeMetadata(row),
      studentName: row.student_name,
      studentEmail: row.student_email,
      pages: await Promise.all(pages.map((page) => this.toPage(page))),
    };
  }

  private async toPage(page: SubmissionPageRow): Promise<PaperSubmissionPage> {
    return {
      id: page.id,
      submissionId: page.submission_id,
      storagePath: page.storage_path,
      mimeType: page.mime_type,
      sizeBytes: page.size_bytes,
      pageIndex: page.page_index,
      annotations: page.annotations ?? { strokes: [] },
      annotatedAt: iso(page.annotated_at),
      createdAt: iso(page.created_at)!,
      url: await contentStorage.signedUrl(page.storage_path),
    };
  }
}
