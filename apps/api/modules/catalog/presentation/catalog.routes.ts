import { Hono } from 'hono';
import type { AppEnv } from '../../../core/http/app-env';
import { getSecuritySettings } from '../../../lib/security-settings';
import { adminMiddleware } from '../../../middleware/admin';
import { authMiddleware, optionalAuthMiddleware } from '../../../middleware/auth';
import { classAccessMiddleware } from '../../../middleware/class-access';
import { uploadBodyLimit } from '../../../middleware/request-limits';
import { clientIp, rateLimit } from '../../rate-limit/presentation/rate-limit.middleware';
import type { CatalogController } from './catalog.controller';

/** Signed-in identity, or the guest's IP (never a shared class code bucket). */
const accessKey = (c: Parameters<typeof clientIp>[0]) => c.get('userId') ?? clientIp(c);

export function createCatalogRoutes(controller: CatalogController) {
  const routes = new Hono<AppEnv>();

  // Semesters and classes are administrative catalog metadata. Require a
  // signed-in session so anonymous callers cannot enumerate the structure.
  routes.get('/semesters', authMiddleware, controller.listSemesters);
  routes.get('/classes', authMiddleware, controller.listClasses);
  routes.patch('/me/classroom', authMiddleware, controller.selectClassroom);

  // Class-scoped learning content: a signed-in student's class or a verified
  // guest enrollment code. The code is rechecked on every request.
  routes.get('/subjects', optionalAuthMiddleware, classAccessMiddleware, controller.listSubjects);
  routes.get(
    '/subjects/:id/tree',
    optionalAuthMiddleware,
    classAccessMiddleware,
    controller.subjectTree,
  );
  routes.get('/chapters', optionalAuthMiddleware, classAccessMiddleware, controller.listChapters);
  routes.get('/topics', optionalAuthMiddleware, classAccessMiddleware, controller.listTopics);
  routes.get(
    '/questions',
    optionalAuthMiddleware,
    classAccessMiddleware,
    rateLimit({
      name: 'catalog-questions',
      windowMs: () => getSecuritySettings().rateLimit.windowMs,
      max: () => Math.max(10, Math.floor(getSecuritySettings().rateLimit.max / 4)),
      key: accessKey,
    }),
    controller.listQuestions,
  );
  routes.get(
    '/chapters/:id/content',
    optionalAuthMiddleware,
    classAccessMiddleware,
    controller.listContent,
  );
  routes.get(
    '/chapters/:id/content/folders',
    optionalAuthMiddleware,
    classAccessMiddleware,
    controller.listFolders,
  );
  routes.get('/content/signed', optionalAuthMiddleware, controller.signedContent);
  routes.get(
    '/content/:id/download',
    optionalAuthMiddleware,
    classAccessMiddleware,
    rateLimit({
      name: 'catalog-download',
      windowMs: () => getSecuritySettings().rateLimit.windowMs,
      max: () => Math.max(10, Math.floor(getSecuritySettings().rateLimit.max / 6)),
      key: accessKey,
    }),
    controller.downloadContent,
  );
  routes.get(
    '/assignments/mine',
    optionalAuthMiddleware,
    classAccessMiddleware,
    controller.listMyAssignments,
  );
  routes.post(
    '/assignments/:id/verify-password',
    optionalAuthMiddleware,
    classAccessMiddleware,
    rateLimit({
      name: 'assignment-password',
      windowMs: () => getSecuritySettings().rateLimit.windowMs,
      max: () => Math.max(10, Math.floor(getSecuritySettings().rateLimit.max / 3)),
      key: accessKey,
    }),
    controller.verifyAssignmentPassword,
  );

  // Midterm exam periods: readable by enrolled/verified students, managed by admins.
  routes.get('/midterms', optionalAuthMiddleware, classAccessMiddleware, controller.listMidterms);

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
  routes.post(
    '/questions/:id/image',
    authMiddleware,
    adminMiddleware,
    uploadBodyLimit(),
    controller.uploadQuestionImage,
  );
  routes.post(
    '/questions/:id/pdf',
    authMiddleware,
    adminMiddleware,
    uploadBodyLimit(),
    controller.uploadQuestionPdf,
  );
  routes.delete(
    '/questions/:id/assets/:kind',
    authMiddleware,
    adminMiddleware,
    controller.removeQuestionAsset,
  );

  routes.post(
    '/chapters/:id/content',
    authMiddleware,
    adminMiddleware,
    uploadBodyLimit(),
    controller.uploadContent,
  );
  routes.post(
    '/chapters/:id/content/image',
    authMiddleware,
    adminMiddleware,
    uploadBodyLimit(),
    controller.uploadImage,
  );
  routes.post(
    '/chapters/:id/content/zip',
    authMiddleware,
    adminMiddleware,
    uploadBodyLimit(60 * 1024 * 1024),
    controller.uploadZip,
  );
  routes.post(
    '/chapters/:id/content/link',
    authMiddleware,
    adminMiddleware,
    controller.createLinkContent,
  );
  routes.post(
    '/chapters/:id/content/folders',
    authMiddleware,
    adminMiddleware,
    controller.createFolder,
  );
  routes.patch('/content/folders/:id', authMiddleware, adminMiddleware, controller.updateFolder);
  routes.delete('/content/folders/:id', authMiddleware, adminMiddleware, controller.deleteFolder);
  routes.patch('/content/:id/folder', authMiddleware, adminMiddleware, controller.moveContent);
  routes.delete('/content/:id', authMiddleware, adminMiddleware, controller.deleteContent);

  routes.get('/assignments', authMiddleware, adminMiddleware, controller.listAssignments);
  routes.post('/assignments', authMiddleware, adminMiddleware, controller.createAssignment);
  routes.patch('/assignments/:id', authMiddleware, adminMiddleware, controller.updateAssignment);
  routes.post(
    '/assignments/:id/pdf',
    authMiddleware,
    adminMiddleware,
    uploadBodyLimit(60 * 1024 * 1024),
    controller.uploadInstructionFile,
  );
  routes.delete(
    '/assignments/:id/pdf',
    authMiddleware,
    adminMiddleware,
    controller.removeInstructionFile,
  );
  routes.delete('/assignments/:id', authMiddleware, adminMiddleware, controller.deleteAssignment);

  return routes;
}
