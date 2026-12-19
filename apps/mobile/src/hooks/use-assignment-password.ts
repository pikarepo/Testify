import { HttpError, useVerifyAssignmentPassword } from 'app-frontend';
import type { Id } from 'app-shared';
import { useState } from 'react';
import {
  clearAssignmentPassword,
  getAssignmentPassword,
  storeAssignmentPassword,
} from '@/lib/assignment-unlock';

/**
 * Shared password gate for quizzes, file assignments and paper uploads.
 *
 * The verified password lives in the in-memory assignment unlock store for
 * the current owner. It is sent with each protected request and cleared on a
 * 403 answer or when the student locks the assignment again.
 */
export function useAssignmentPassword(
  assignmentId: Id,
  requiresPassword: boolean | undefined,
  owner: string,
) {
  const verifyPassword = useVerifyAssignmentPassword();
  const [input, setInput] = useState('');
  const [unlocked, setUnlocked] = useState(() =>
    assignmentId ? Boolean(getAssignmentPassword(owner, assignmentId)) : false,
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const storedPassword = assignmentId ? getAssignmentPassword(owner, assignmentId) : undefined;
  const needsPassword = Boolean(requiresPassword);
  const isUnlocked = !needsPassword || Boolean(storedPassword) || unlocked;
  const activePassword = storedPassword ?? (unlocked ? input.trim() || undefined : undefined);

  async function unlock(): Promise<boolean> {
    const trimmed = input.trim();
    if (!trimmed) {
      setError('Enter the assignment password.');
      return false;
    }
    if (!assignmentId) return false;
    setError('');
    setBusy(true);
    try {
      await verifyPassword.mutateAsync({ assignmentId, password: trimmed });
      storeAssignmentPassword(owner, assignmentId, trimmed);
      setUnlocked(true);
      setInput('');
      return true;
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not unlock this assignment.');
      return false;
    } finally {
      setBusy(false);
    }
  }

  function lock(): void {
    if (!assignmentId) return;
    clearAssignmentPassword(owner, assignmentId);
    setUnlocked(false);
    setInput('');
    setError('');
  }

  function handlePasswordError(cause: unknown, fallback: string): void {
    if (cause instanceof HttpError && cause.status === 403 && assignmentId) {
      clearAssignmentPassword(owner, assignmentId);
      setUnlocked(false);
    }
    setError(cause instanceof Error ? cause.message : fallback);
  }

  function clearError(): void {
    setError('');
  }

  return {
    input,
    setInput,
    busy,
    error,
    clearError,
    needsPassword,
    isUnlocked,
    activePassword,
    unlock,
    lock,
    handlePasswordError,
  };
}
