import { describe, expect, spyOn, test } from 'bun:test';
import { Hono } from 'hono';
import { registerErrorHandler } from '../error-handler';

function appThrowing(error: unknown): Hono {
  const app = new Hono();
  registerErrorHandler(app);
  app.get('/boom', () => {
    throw error;
  });
  return app;
}

describe('registerErrorHandler', () => {
  test('does not expose raw Error messages to the client', async () => {
    const log = spyOn(console, 'error').mockImplementation(() => {});
    try {
      const response = await appThrowing(
        new Error('new row violates row-level security policy for table "profiles"'),
      ).request('/boom');
      const body = (await response.json()) as { error: { message: string } };

      expect(response.status).toBe(500);
      expect(body.error.message).toBe(
        'An internal server error occurred. Please try again later.',
      );
      expect(JSON.stringify(body)).not.toContain('row-level security');
    } finally {
      log.mockRestore();
    }
  });

  test('keeps intentionally safe AppError messages', async () => {
    const log = spyOn(console, 'error').mockImplementation(() => {});
    try {
      const response = await appThrowing(
        new (await import('app-domain')).UnauthorizedError('An authentication token is required.'),
      ).request('/boom');
      const body = (await response.json()) as { error: { message: string } };

      expect(response.status).toBe(401);
      expect(body.error.message).toBe('An authentication token is required.');
    } finally {
      log.mockRestore();
    }
  });
});
