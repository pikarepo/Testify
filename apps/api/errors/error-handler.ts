import type { Context } from 'hono';
import type { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { ZodError } from 'zod';
import { AppError } from './app-error';

function sanitizeStatus(code: unknown): number {
  const num = Number(code);
  if (num >= 400 && num <= 599) return num;
  return 500;
}

export function registerErrorHandler(app: Hono): void {
  app.onError((err: unknown, c: Context) => {
    const isDev = process.env.NODE_ENV !== 'production';

    let status = 500;
    let code = 'INTERNAL_ERROR';
    let message = 'An internal server error occurred. Please try again later.';
    let issues: unknown;

    if (err instanceof ZodError) {
      status = 400;
      code = 'VALIDATION_ERROR';
      message = 'The request is invalid. Please review the highlighted fields.';
      issues = err.issues.map((issue) => ({
        field: issue.path.join('.'),
        message: issue.message,
      }));
    } else if (err instanceof AppError) {
      status = sanitizeStatus(err.status);
      code = err.code;
      message = err.message;
      issues = err.issues;
    } else if (err instanceof SyntaxError) {
      status = 400;
      code = 'VALIDATION_ERROR';
      message = 'The request body must contain valid JSON.';
    } else if (err instanceof HTTPException) {
      if (err.res) return err.res;
      status = sanitizeStatus(err.status);
      code = 'HTTP_ERROR';
      message = err.message;
    } else if (err instanceof Error) {
      message = isDev ? err.message : 'An unexpected error occurred. Please try again later.';
      console.error('[api]', err);
    }

    return c.json(
      {
        success: false,
        error: {
          code,
          message,
          ...(issues ? { issues } : {}),
        },
      },
      status as never,
    );
  });

  app.notFound((c: Context) =>
    c.json(
      {
        success: false,
        error: {
          code: 'NOT_FOUND',
          message: 'The requested route was not found.',
        },
      },
      404,
    ),
  );
}
