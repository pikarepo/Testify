import { createMiddleware } from 'hono/factory';
import type { AppEnv } from '../core/http/app-env';
import { ForbiddenError } from '../errors/app-error';

export const adminMiddleware = createMiddleware<AppEnv>(async (c, next) => {
  if (c.get('profile').role !== 'admin') {
    throw new ForbiddenError('Administrator access is required for this action.');
  }
  await next();
});
