import { AppError } from '../errors/app-error';

/** AppError plus the safe, machine-readable code reported by Postgres. */
export type DatabaseAppError = AppError & { databaseCode?: string };

const SAFE_DATABASE_CODE = /^[A-Za-z0-9_]+$/;

export function isUniqueViolation(error: unknown): boolean {
  return (error as { code?: unknown } | null)?.code === '23505';
}

/**
 * Translate a driver error at the infrastructure boundary. The raw error stays
 * in the server log; the client only sees the caller's generic fallback.
 */
export function toDatabaseError(error: unknown, fallback: string): AppError {
  console.error('[api]', error);

  const appError = new AppError(fallback, 500, 'DATABASE_ERROR');
  appError.cause = error;
  const code = (error as { code?: unknown } | null)?.code;
  if (typeof code === 'string' && SAFE_DATABASE_CODE.test(code)) {
    (appError as DatabaseAppError).databaseCode = code;
  }
  return appError;
}
