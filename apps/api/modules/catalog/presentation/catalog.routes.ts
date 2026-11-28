import { Hono } from 'hono';
import type { AppEnv } from '../../../core/http/app-env';
import { adminMiddleware } from '../../../middleware/admin';
import { authMiddleware } from '../../../middleware/auth';
import type { CatalogController } from './catalog.controller';

export function createCatalogRoutes(controller: CatalogController) {
  const routes = new Hono<AppEnv>();

  // Students need to discover semesters, classes and their assigned subjects.
  routes.get('/semesters', authMiddleware, controller.listSemesters);
  routes.get('/classes', authMiddleware, controller.listClasses);
  routes.get('/subjects', authMiddleware, controller.listSubjects);
  routes.get('/subjects/:id/tree', authMiddleware, controller.subjectTree);
  routes.get('/chapters', authMiddleware, controller.listChapters);
  routes.get('/topics', authMiddleware, controller.listTopics);
  routes.get('/questions', authMiddleware, controller.listQuestions);
  routes.get('/chapters/:id/content', authMiddleware, controller.listContent);
  routes.get('/assignments/mine', authMiddleware, controller.listMyAssignments);
  routes.patch('/me/classroom', authMiddleware, controller.selectClassroom);

  // Midterm exam periods: readable by students, managed by admins.
  routes.get('/midterms', authMiddleware, controller.listMidterms);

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
  routes.patch('/questions/:id', authMiddleware, adminMiddleware, controller.updateQuestion);
  routes.delete('/questions/:id', authMiddleware, adminMiddleware, controller.deleteQuestion);
  routes.post('/questions/:id/image', authMiddleware, adminMiddleware, controller.uploadQuestionImage);
  routes.post('/questions/:id/pdf', authMiddleware, adminMiddleware, controller.uploadQuestionPdf);
  routes.delete(
    '/questions/:id/assets/:kind',
    authMiddleware,
    adminMiddleware,
    controller.removeQuestionAsset,
  );

  routes.post('/chapters/:id/content', authMiddleware, adminMiddleware, controller.uploadContent);
  routes.post('/chapters/:id/content/image', authMiddleware, adminMiddleware, controller.uploadImage);
  routes.post('/chapters/:id/content/link', authMiddleware, adminMiddleware, controller.createLinkContent);
  routes.delete('/content/:id', authMiddleware, adminMiddleware, controller.deleteContent);

  routes.get('/assignments', authMiddleware, adminMiddleware, controller.listAssignments);
  routes.post('/assignments', authMiddleware, adminMiddleware, controller.createAssignment);
  routes.patch('/assignments/:id', authMiddleware, adminMiddleware, controller.updateAssignment);
  routes.delete('/assignments/:id', authMiddleware, adminMiddleware, controller.deleteAssignment);

  return routes;
}
