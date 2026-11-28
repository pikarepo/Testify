import type { PostgrestError } from '@supabase/supabase-js';
import { AppError } from '../errors/app-error';

export function failOnDbError(error: PostgrestError | null, fallback: string): void {
  if (error) {
    // Never send PostgREST/Postgres details to the browser. Keep the original
    // error only for server-side logs where it is useful for debugging.
    throw new AppError(fallback, 500, 'DATABASE_ERROR');
  }
}
