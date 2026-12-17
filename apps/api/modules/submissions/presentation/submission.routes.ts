import { Hono } from 'hono';
import type { AppEnv } from '../../../core/http/app-env';
import { adminMiddleware } from '../../../middleware/admin';
import { authMiddleware } from '../../../middleware/auth';
import { uploadBodyLimit } from '../../../middleware/request-limits';
import type { SubmissionController } from './submission.controller';

/**
 * Paper submissions are student-owned drafts until submitted; the student
 * routes only ever resolve rows for the caller's own profile. Admin routes
 * list and annotate any submission for review.
 */
export function createSubmissionRoutes(controller: SubmissionController) {
  const routes = new Hono<AppEnv>();

  routes.use('*', authMiddleware);

  routes.get('/assignments/:assignmentId/mine', controller.mine);
  routes.post(
    '/assignments/:assignmentId/pages',
    uploadBodyLimit(15 * 1024 * 1024),
    controller.addPage,
  );
  routes.delete('/assignments/:assignmentId/pages/:pageId', controller.deletePage);
  routes.post(
    '/assignments/:assignmentId/file',
    uploadBodyLimit(60 * 1024 * 1024),
    controller.uploadFile,
  );
  routes.delete('/assignments/:assignmentId/file', controller.deleteFile);
  routes.post('/assignments/:assignmentId/submit', controller.submit);
  routes.post('/assignments/:assignmentId/submit-paper', controller.submitPaper);

  routes.get('/assignments/:assignmentId', adminMiddleware, controller.listForAssignment);
  routes.patch('/pages/:pageId/annotations', adminMiddleware, controller.saveAnnotations);
  routes.get('/:submissionId', adminMiddleware, controller.getForAdmin);
  routes.delete('/:submissionId', adminMiddleware, controller.deleteForAdmin);

  return routes;
}
