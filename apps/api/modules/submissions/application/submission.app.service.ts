import type { ProfileSnapshot } from 'app-domain';
import type { Id, PaperAnnotations, PaperSubmission, PaperSubmissionPage } from 'app-shared';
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

/** Timestamps the schema requires, so callers get a string back. */
function isoRequired(value: Date | string): string {
  return new Date(value).toISOString();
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

  async getMine(assignmentId: Id, profile: ProfileSnapshot): Promise<PaperSubmission | null> {
    await this.catalog.getAssignable(assignmentId, profile, undefined, { allowExpired: true });
    const row = await this.repository.findForStudent(assignmentId, profile.id);
    return row ? this.serialize(row) : null;
  }

  async addPage(
    assignmentId: Id,
    profile: ProfileSnapshot,
    file: File,
    password?: string,
  ): Promise<PaperSubmissionPage> {
    const assignment = await this.catalog.getAssignable(assignmentId, profile, undefined, {
      expectKind: 'quiz',
    });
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

  async deletePage(
    assignmentId: Id,
    pageId: Id,
    profile: ProfileSnapshot,
    password?: string,
  ): Promise<void> {
    const assignment = await this.catalog.getAssignable(assignmentId, profile, undefined, {
      expectKind: 'quiz',
    });
    await this.catalog.verifyAssignmentPassword(assignment, password);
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

  async uploadFile(
    assignmentId: Id,
    profile: ProfileSnapshot,
    file: File,
    password?: string,
  ): Promise<PaperSubmission> {
    const assignment = await this.catalog.getAssignable(assignmentId, profile, undefined, {
      expectKind: 'file_assignment',
    });
    await this.catalog.verifyAssignmentPassword(assignment, password);
    const submission = await this.repository.ensure(assignmentId, profile.id);
    if (submission.status === 'submitted') {
      throw new ForbiddenError(
        'This assignment was already submitted and can no longer be changed.',
      );
    }
    const name = file.name.trim();
    const uploaded = await contentStorage.uploadAssignmentFile(`submissions/${profile.id}`, file);
    try {
      const updated = await this.repository.setFile(submission.id, {
        filePath: uploaded.path,
        fileName: name || 'submission',
        mimeType: uploaded.mimeType,
        sizeBytes: uploaded.sizeBytes,
      });
      if (!updated) throw new NotFoundError('The submission no longer exists.');
      await contentStorage.remove(submission.file_path);
      return this.serialize(updated);
    } catch (error) {
      await contentStorage.remove(uploaded.path);
      throw error;
    }
  }

  async deleteFile(
    assignmentId: Id,
    profile: ProfileSnapshot,
    password?: string,
  ): Promise<PaperSubmission | null> {
    const assignment = await this.catalog.getAssignable(assignmentId, profile, undefined, {
      expectKind: 'file_assignment',
    });
    await this.catalog.verifyAssignmentPassword(assignment, password);
    const submission = await this.repository.findForStudent(assignmentId, profile.id);
    if (!submission) return null;
    if (submission.status === 'submitted') {
      throw new ForbiddenError(
        'This assignment was already submitted and can no longer be changed.',
      );
    }
    const previousPath = submission.file_path;
    await this.repository.clearFile(submission.id);
    await contentStorage.remove(previousPath);
    const updated = await this.repository.findForStudent(assignmentId, profile.id);
    return updated ? this.serialize(updated) : null;
  }

  async submit(
    assignmentId: Id,
    profile: ProfileSnapshot,
    password?: string,
  ): Promise<PaperSubmission> {
    const assignment = await this.catalog.getAssignable(assignmentId, profile, undefined, {
      expectKind: 'file_assignment',
    });
    await this.catalog.verifyAssignmentPassword(assignment, password);
    const submission = await this.repository.findForStudent(assignmentId, profile.id);
    if (!submission) throw new NotFoundError('Upload your file before submitting.');
    if (submission.status === 'submitted') return this.serialize(submission);
    if (!submission.file_path) {
      throw new NotFoundError('Upload your PDF or ZIP file before submitting.');
    }
    const updated = await this.repository.markSubmitted(submission.id);
    if (!updated) throw new NotFoundError('The submission no longer exists.');
    return this.serialize(updated);
  }

  async submitPaper(
    assignmentId: Id,
    profile: ProfileSnapshot,
    password?: string,
  ): Promise<PaperSubmission> {
    return this.submitPaperInner(assignmentId, profile, password);
  }

  private async submitPaperInner(
    assignmentId: Id,
    profile: ProfileSnapshot,
    password?: string,
  ): Promise<PaperSubmission> {
    const assignment = await this.catalog.getAssignable(assignmentId, profile, undefined, {
      expectKind: 'quiz',
    });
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

  async listForAssignment(assignmentId: Id): Promise<PaperSubmission[]> {
    if (!(await this.repository.assignmentExists(assignmentId))) {
      throw new NotFoundError('Quiz assignment not found.');
    }
    const rows = await this.repository.listByAssignment(assignmentId);
    return Promise.all(
      rows.map(async (row) => ({
        ...this.serializeMetadata(row),
        ...(row.file_path ? { fileUrl: await contentStorage.signedUrl(row.file_path) } : {}),
        pages: [],
        studentName: row.student_name ?? '',
        studentEmail: row.student_email ?? '',
      })),
    );
  }

  async getForAdmin(submissionId: Id): Promise<PaperSubmission> {
    const row = await this.repository.findById(submissionId);
    if (!row) throw new NotFoundError('Paper submission not found.');
    return this.serialize(row);
  }

  /** Admin delete: removes the row and every uploaded page or file from storage. */
  async deleteSubmission(submissionId: Id): Promise<void> {
    const paths = await this.repository.deleteSubmission(submissionId);
    if (paths === null) throw new NotFoundError('Paper submission not found.');
    const uniquePaths = [...new Set(paths)];
    await Promise.all(uniquePaths.map((path) => contentStorage.remove(path)));
  }

  async saveAnnotations(
    pageId: Id,
    annotations: PaperAnnotations,
    adminId: Id,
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
      createdAt: isoRequired(row.created_at),
      updatedAt: isoRequired(row.updated_at),
      ...(row.page_count === undefined ? {} : { pageCount: row.page_count }),
      ...(row.file_path
        ? {
            fileName: row.file_name ?? '',
            fileMimeType: row.file_mime_type ?? null,
            fileSizeBytes: row.file_size_bytes ?? null,
          }
        : {}),
    };
  }

  private async serialize(row: SubmissionRow): Promise<PaperSubmission> {
    const pages = await this.repository.pages(row.id);
    return {
      ...this.serializeMetadata(row),
      studentName: row.student_name,
      studentEmail: row.student_email,
      ...(row.file_path
        ? {
            fileName: row.file_name ?? '',
            fileMimeType: row.file_mime_type ?? null,
            fileSizeBytes: row.file_size_bytes ?? null,
            fileUrl: await contentStorage.signedUrl(row.file_path),
          }
        : {}),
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
      createdAt: isoRequired(page.created_at),
      url: await contentStorage.signedUrl(page.storage_path),
    };
  }
}
