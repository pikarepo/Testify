import type { Context, Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { ZodError } from 'zod';
import { AppError } from './app-error';

function sanitizeStatus(code: unknown): number {
  const num = Number(code);
  if (num >= 400 && num <= 599) return num;
  return 500;
}

const SAFE_INTERNAL_MESSAGE = 'An internal server error occurred. Please try again later.';

interface SafeEnvelope {
  success: false;
  error: {
    code: string;
    message: string;
    issues?: unknown;
  };
}

function isSafeEnvelope(value: unknown): value is SafeEnvelope {
  if (typeof value !== 'object' || value === null) return false;
  const envelope = value as Record<string, unknown>;
  if (envelope.success !== false) return false;
  const error = envelope.error;
  if (typeof error !== 'object' || error === null) return false;
  const details = error as Record<string, unknown>;
  return typeof details.code === 'string' && typeof details.message === 'string';
}

function sanitizeIssues(value: unknown): unknown | undefined {
  if (!Array.isArray(value)) return undefined;
  return value
    .filter(
      (issue): issue is Record<string, unknown> => typeof issue === 'object' && issue !== null,
    )
    .map((issue) => ({
      field: typeof issue.field === 'string' ? issue.field : '',
      message: typeof issue.message === 'string' ? issue.message : '',
    }));
}

async function readSafeEnvelope(res: Response): Promise<SafeEnvelope | null> {
  try {
    const body: unknown = await res.json();
    return isSafeEnvelope(body) ? body : null;
  } catch {
    return null;
  }
}

export function registerErrorHandler(app: Hono): void {
  app.onError(async (err: unknown, c: Context) => {
    let status = 500;
    let code = 'INTERNAL_ERROR';
    let message = SAFE_INTERNAL_MESSAGE;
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
      status = sanitizeStatus(err.status);
      code = 'HTTP_ERROR';
      message = err.message || SAFE_INTERNAL_MESSAGE;
      if (err.res) {
        const envelope = await readSafeEnvelope(err.res);
        if (envelope) {
          code = envelope.error.code;
          message = envelope.error.message;
          const safeIssues = sanitizeIssues(envelope.error.issues);
          if (safeIssues) issues = safeIssues;
        }
      }
    } else if (err instanceof Error) {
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
