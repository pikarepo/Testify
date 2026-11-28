import { describe, expect, test } from 'bun:test';
import { AppError } from '../../errors/app-error';
import { failOnDbError } from '../supabase-errors';

const rawDatabaseError = {
  message: 'new row violates row-level security policy for table "profiles"',
  details: null,
  hint: null,
  code: '42501',
};

describe('failOnDbError', () => {
  test('replaces raw Postgres messages with a safe fallback', () => {
    try {
      failOnDbError(rawDatabaseError as never, 'Could not create the profile.');
      expect.unreachable('failOnDbError should throw');
    } catch (error) {
      expect(error).toBeInstanceOf(AppError);
      expect((error as AppError).message).toBe('Could not create the profile.');
      expect((error as AppError).code).toBe('DATABASE_ERROR');
      expect((error as AppError).message).not.toContain('row-level security');
    }
  });

  test('does nothing when there is no database error', () => {
    expect(() => failOnDbError(null, 'Could not create the profile.')).not.toThrow();
  });
});
