import { describe, expect, spyOn, test } from 'bun:test';
import { AppError } from '../../errors/app-error';
import { type DatabaseAppError, failOnDbError } from '../supabase-errors';

function rawDatabaseError(code: string) {
  return {
    message: 'new row violates row-level security policy for table "profiles"',
    details: null,
    hint: null,
    code,
  };
}

function catchFailure(raw: ReturnType<typeof rawDatabaseError>): DatabaseAppError {
  try {
    failOnDbError(raw as never, 'Could not create the profile.');
    throw new Error('failOnDbError should throw');
  } catch (error) {
    expect(error).toBeInstanceOf(AppError);
    return error as DatabaseAppError;
  }
}

describe('failOnDbError', () => {
  for (const code of ['23505', '42501', 'PGRST205']) {
    test(`sanitizes the response while preserving the ${code} database code`, () => {
      const raw = rawDatabaseError(code);
      const log = spyOn(console, 'error').mockImplementation(() => {});
      try {
        const error = catchFailure(raw);

        expect(error.message).toBe('Could not create the profile.');
        expect(error.code).toBe('DATABASE_ERROR');
        expect(error.status).toBe(500);
        expect(error.message).not.toContain('row-level security');
        expect(error.databaseCode).toBe(code);
        expect(error.cause).toBe(raw);
        expect(log).toHaveBeenCalledTimes(1);
        expect(log).toHaveBeenCalledWith('[api]', raw);
      } finally {
        log.mockRestore();
      }
    });
  }

  test('does nothing when there is no database error', () => {
    const log = spyOn(console, 'error').mockImplementation(() => {});
    try {
      expect(() => failOnDbError(null, 'Could not create the profile.')).not.toThrow();
      expect(log).not.toHaveBeenCalled();
    } finally {
      log.mockRestore();
    }
  });
});
