import type { PostgrestError } from '@supabase/supabase-js';
import { AppError } from '../errors/app-error';

export function failOnDbError(error: PostgrestError | null, fallback: string): void {
  if (error) {
    throw new AppError(error.message || fallback, 500, 'DATABASE_ERROR');
  }
}
