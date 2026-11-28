import { createMiddleware } from 'hono/factory';
import type { AppEnv } from '../core/http/app-env';
import { ForbiddenError } from '../errors/app-error';

/**
 * Learning features are available only after a student has joined a class.
 * Use after `authMiddleware`. Admins are exempt so they can keep managing the
 * catalog without being enrolled themselves.
 */
export const enrollmentMiddleware = createMiddleware<AppEnv>(async (c, next) => {
  const profile = c.get('profile');
  if (!profile) {
    throw new ForbiddenError('Sign in to access learning features.');
  }
  if (profile.role === 'admin') {
    await next();
    return;
  }
  if (!profile.classId) {
    throw new ForbiddenError(
      'Select your class to unlock practice, graded tests and results.',
    );
  }
  await next();
});
