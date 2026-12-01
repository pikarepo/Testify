import { Hono } from 'hono';
import type { AppEnv } from '../../../core/http/app-env';
import { getSecuritySettings } from '../../../lib/security-settings';
import { adminMiddleware } from '../../../middleware/admin';
import { authMiddleware } from '../../../middleware/auth';
import { enrollmentMiddleware } from '../../../middleware/enrollment';
import { rateLimit } from '../../../middleware/rate-limit';
import { uploadBodyLimit } from '../../../middleware/request-limits';
import type { CatalogController } from './catalog.controller';

export function createCatalogRoutes(controller: CatalogController) {
  const routes = new Hono<AppEnv>();

  // Semesters, classes and classroom selection stay open to signed-in students
  // so they can enrol. Everything else is gated on an enrolled classroom.
  routes.get('/semesters', authMiddleware, controller.listSemesters);
  routes.get('/classes', authMiddleware, controller.listClasses);
  routes.patch('/me/classroom', authMiddleware, controller.selectClassroom);
  routes.get('/subjects', authMiddleware, enrollmentMiddleware, controller.listSubjects);
  routes.get(
    '/subjects/:id/tree',
    authMiddleware,
    enrollmentMiddleware,
    controller.subjectTree,
  );
  routes.get('/chapters', authMiddleware, enrollmentMiddleware, controller.listChapters);
  routes.get('/topics', authMiddleware, enrollmentMiddleware, controller.listTopics);
  routes.get(
    '/questions',
    authMiddleware,
    enrollmentMiddleware,
    rateLimit({
      name: 'catalog-questions',
      windowMs: () => getSecuritySettings().rateLimit.windowMs,
      max: () => Math.max(10, Math.floor(getSecuritySettings().rateLimit.max / 4)),
      key: (c) => c.get('profile').id,
    }),
    controller.listQuestions,
  );
  routes.get(
    '/chapters/:id/content',
    authMiddleware,
    enrollmentMiddleware,
    controller.listContent,
  );
  routes.get(
    '/content/:id/download',
    authMiddleware,
    enrollmentMiddleware,
    rateLimit({
      name: 'catalog-download',
      windowMs: () => getSecuritySettings().rateLimit.windowMs,
      max: () => Math.max(10, Math.floor(getSecuritySettings().rateLimit.max / 6)),
      key: (c) => c.get('profile').id,
    }),
    controller.downloadContent,
  );
  routes.get(
    '/assignments/mine',
    authMiddleware,
    enrollmentMiddleware,
    controller.listMyAssignments,
  );

  // Midterm exam periods: readable by enrolled students, managed by admins.
  routes.get('/midterms', authMiddleware, enrollmentMiddleware, controller.listMidterms);

  // Every write is admin-only.
  routes.post('/midterms', authMiddleware, adminMiddleware, controller.createMidterm);
  routes.patch('/midterms/:id', authMiddleware, adminMiddleware, controller.updateMidterm);
  routes.delete('/midterms/:id', authMiddleware, adminMiddleware, controller.deleteMidterm);

  routes.post('/semesters', authMiddleware, adminMiddleware, controller.createSemester);
  routes.patch('/semesters/:id', authMiddleware, adminMiddleware, controller.updateSemester);
  routes.delete('/semesters/:id', authMiddleware, adminMiddleware, controller.deleteSemester);

  routes.post('/classes', authMiddleware, adminMiddleware, controller.createClass);
  routes.patch('/classes/:id', authMiddleware, adminMiddleware, controller.updateClass);
  routes.delete('/classes/:id', authMiddleware, adminMiddleware, controller.deleteClass);

  routes.post('/subjects', authMiddleware, adminMiddleware, controller.createSubject);
  routes.patch('/subjects/:id', authMiddleware, adminMiddleware, controller.updateSubject);
  routes.delete('/subjects/:id', authMiddleware, adminMiddleware, controller.deleteSubject);
  routes.post('/subjects/:id/assign', authMiddleware, adminMiddleware, controller.assignSubject);
  routes.delete(
    '/subjects/:id/assign/:classId',
    authMiddleware,
    adminMiddleware,
    controller.unassignSubject,
  );

  routes.get('/chapters/all', authMiddleware, adminMiddleware, controller.listAllChapters);
  routes.post('/chapters', authMiddleware, adminMiddleware, controller.createChapter);
  routes.patch('/chapters/:id', authMiddleware, adminMiddleware, controller.updateChapter);
  routes.delete('/chapters/:id', authMiddleware, adminMiddleware, controller.deleteChapter);

  routes.post('/topics', authMiddleware, adminMiddleware, controller.createTopic);
  routes.patch('/topics/:id', authMiddleware, adminMiddleware, controller.updateTopic);
  routes.delete('/topics/:id', authMiddleware, adminMiddleware, controller.deleteTopic);

  routes.post('/questions', authMiddleware, adminMiddleware, controller.createQuestion);
  routes.post('/questions/bulk', authMiddleware, adminMiddleware, controller.uploadQuestions);
  routes.post('/import', authMiddleware, adminMiddleware, controller.importCatalog);
  routes.patch('/questions/:id', authMiddleware, adminMiddleware, controller.updateQuestion);
  routes.delete('/questions', authMiddleware, adminMiddleware, controller.deleteQuestions);
  routes.delete('/questions/:id', authMiddleware, adminMiddleware, controller.deleteQuestion);
  routes.post('/questions/:id/image', authMiddleware, adminMiddleware, uploadBodyLimit(), controller.uploadQuestionImage);
  routes.post('/questions/:id/pdf', authMiddleware, adminMiddleware, uploadBodyLimit(), controller.uploadQuestionPdf);
  routes.delete(
    '/questions/:id/assets/:kind',
    authMiddleware,
    adminMiddleware,
    controller.removeQuestionAsset,
  );

  routes.post('/chapters/:id/content', authMiddleware, adminMiddleware, uploadBodyLimit(), controller.uploadContent);
  routes.post('/chapters/:id/content/image', authMiddleware, adminMiddleware, uploadBodyLimit(), controller.uploadImage);
  routes.post('/chapters/:id/content/zip', authMiddleware, adminMiddleware, uploadBodyLimit(60 * 1024 * 1024), controller.uploadZip);
  routes.post('/chapters/:id/content/link', authMiddleware, adminMiddleware, controller.createLinkContent);
  routes.delete('/content/:id', authMiddleware, adminMiddleware, controller.deleteContent);

  routes.get('/assignments', authMiddleware, adminMiddleware, controller.listAssignments);
  routes.post('/assignments', authMiddleware, adminMiddleware, controller.createAssignment);
  routes.patch('/assignments/:id', authMiddleware, adminMiddleware, controller.updateAssignment);
  routes.delete('/assignments/:id', authMiddleware, adminMiddleware, controller.deleteAssignment);

  return routes;
}
