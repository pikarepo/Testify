import { describe, expect, test } from 'bun:test';
import { HttpError } from './http-error';

describe('HttpError', () => {
  test('preserves the status, code, message and issues', () => {
    const issues = [{ field: 'count', message: 'Too small' }];
    const error = new HttpError(400, 'VALIDATION_ERROR', 'Invalid input', issues);

    expect(error).toBeInstanceOf(Error);
    expect(error.name).toBe('HttpError');
    expect(error.status).toBe(400);
    expect(error.code).toBe('VALIDATION_ERROR');
    expect(error.message).toBe('Invalid input');
    expect(error.issues).toEqual(issues);
  });

  test('only flags validation errors that carry issues', () => {
    expect(
      new HttpError(400, 'VALIDATION_ERROR', 'bad', [{ field: 'a', message: 'b' }]),
    ).toMatchObject({ isValidationError: true });
    expect(new HttpError(400, 'VALIDATION_ERROR', 'bad')).toMatchObject({
      isValidationError: false,
    });
    expect(new HttpError(400, 'BAD_REQUEST', 'bad', [{ field: 'a', message: 'b' }])).toMatchObject({
      isValidationError: false,
    });
  });

  test('classifies network, abort and auth failures by code or status', () => {
    expect(new HttpError(0, 'NETWORK_ERROR', 'offline').isNetworkError).toBe(true);
    expect(new HttpError(499, 'REQUEST_ABORTED', 'cancelled').isAbortError).toBe(true);

    expect(new HttpError(401, 'INTERNAL_ERROR', 'expired').isAuthError).toBe(true);
    expect(new HttpError(403, 'UNAUTHORIZED', 'nope').isAuthError).toBe(true);
    expect(new HttpError(403, 'FORBIDDEN', 'nope').isAuthError).toBe(false);
  });

  test('keeps the class identity through instanceof checks', () => {
    const error = new HttpError(500, 'INTERNAL_ERROR', 'boom');
    expect(error instanceof HttpError).toBe(true);
    expect(error instanceof Error).toBe(true);
    expect(Object.prototype.toString.call(error)).toBe('[object Error]');
  });
});
