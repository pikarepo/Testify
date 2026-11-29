import { describe, expect, spyOn, test } from 'bun:test';
import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { z } from 'zod';
import { AppError } from '../app-error';
import { registerErrorHandler } from '../error-handler';

function appThrowing(error: unknown): Hono {
  const app = new Hono();
  registerErrorHandler(app);
  app.get('/boom', () => {
    throw error;
  });
  return app;
}

interface ErrorBody {
  success: false;
  error: {
    code: string;
    message: string;
    issues?: Array<{ field: string; message: string }>;
  };
}

async function requestError(error: unknown): Promise<{ status: number; body: ErrorBody }> {
  const response = await appThrowing(error).request('/boom');
  return { status: response.status, body: (await response.json()) as ErrorBody };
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
      expect(body.error.message).toBe('An internal server error occurred. Please try again later.');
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

  test('maps ZodError issues into the standard envelope', async () => {
    const error = (() => {
      try {
        z.object({ code: z.string().min(3) }).parse({ code: 'x' });
      } catch (caught) {
        return caught;
      }
      throw new Error('ZodError should have been thrown');
    })();

    const { status, body } = await requestError(error);

    expect(status).toBe(400);
    expect(body.success).toBe(false);
    expect(body.error.code).toBe('VALIDATION_ERROR');
    expect(body.error.message).toBe(
      'The request is invalid. Please review the highlighted fields.',
    );
    expect(body.error.issues?.[0]?.field).toBe('code');
    expect(body.error.issues?.[0]?.message).toContain('Too small');
  });

  test('preserves AppError issues and code', async () => {
    const { status, body } = await requestError(
      new AppError('Please review the highlighted fields.', 400, 'BAD_REQUEST', [
        { field: 'midtermCode', message: 'Code is already in use.' },
      ]),
    );

    expect(status).toBe(400);
    expect(body.error.code).toBe('BAD_REQUEST');
    expect(body.error.message).toBe('Please review the highlighted fields.');
    expect(body.error.issues).toEqual([
      { field: 'midtermCode', message: 'Code is already in use.' },
    ]);
  });

  test('preserves a safe HTTPException message when there is no custom response', async () => {
    const { status, body } = await requestError(
      new HTTPException(403, { message: 'You cannot edit this quiz.' }),
    );

    expect(status).toBe(403);
    expect(body.success).toBe(false);
    expect(body.error.code).toBe('HTTP_ERROR');
    expect(body.error.message).toBe('You cannot edit this quiz.');
  });

  test('normalizes a custom HTTPException response without leaking its body or headers', async () => {
    const { status, body } = await requestError(
      new HTTPException(401, {
        message: 'Please sign in.',
        res: new Response('internal stack trace for /home/secret', {
          status: 401,
          headers: { 'X-Internal': 'do-not-leak' },
        }),
      }),
    );

    expect(status).toBe(401);
    expect(body).toEqual({
      success: false,
      error: { code: 'HTTP_ERROR', message: 'Please sign in.' },
    });
    expect(JSON.stringify(body)).not.toContain('internal stack trace');
  });

  test('keeps an already-standard custom response body', async () => {
    const { status, body } = await requestError(
      new HTTPException(429, {
        res: new Response(
          JSON.stringify({
            success: false,
            error: { code: 'RATE_LIMITED', message: 'Too many requests.' },
            debug: 'do-not-leak',
          }),
          { status: 429, headers: { 'Content-Type': 'application/json' } },
        ),
      }),
    );

    expect(status).toBe(429);
    expect(body).toEqual({
      success: false,
      error: { code: 'RATE_LIMITED', message: 'Too many requests.' },
    });
  });

  test('sanitizes out-of-range statuses to 500', async () => {
    const appError = await requestError(new AppError('Bad status.', 999, 'BAD_STATUS'));
    expect(appError.status).toBe(500);
    expect(appError.body.error.code).toBe('BAD_STATUS');
    expect(appError.body.error.message).toBe('Bad status.');

    const httpError = await requestError(
      new HTTPException(200 as never, { message: 'Not an error status.' }),
    );
    expect(httpError.status).toBe(500);
    expect(httpError.body.error.message).toBe('Not an error status.');
  });
});
