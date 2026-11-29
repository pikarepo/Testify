import type { PostgrestError } from '@supabase/supabase-js';
import { AppError } from '../errors/app-error';

/** AppError plus the safe, machine-readable code reported by Postgres/PostgREST. */
export type DatabaseAppError = AppError & { databaseCode?: string };

const SAFE_DATABASE_CODE = /^[A-Za-z0-9_]+$/;

export function failOnDbError(error: PostgrestError | null, fallback: string): void {
  if (!error) return;

  // Keep the raw PostgREST/Postgres error in the server log only: the client
  // gets the caller's generic fallback message, never the database details.
  console.error('[api]', error);

  const appError = new AppError(fallback, 500, 'DATABASE_ERROR');
  appError.cause = error;
  if (typeof error.code === 'string' && SAFE_DATABASE_CODE.test(error.code)) {
    (appError as DatabaseAppError).databaseCode = error.code;
  }
  throw appError;
}
