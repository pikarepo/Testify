'use client';

import { useQueryClient } from '@tanstack/react-query';
import { configureEnrollmentCodeProvider, ENROLLMENT_INVALID_EVENT } from 'app-frontend/http';
import { useEffect } from 'react';
import { clearGuestClass, readGuestClass, subscribeGuestClass } from './access';
import { clearAllAssignmentPasswords } from './assignment-unlock';

/**
 * Bridges the centralized access state to the SDK. The enrollment code header
 * is read lazily per request, so content calls made right after verification
 * already carry the code.
 */
export function StudentAccessRuntime() {
  const queryClient = useQueryClient();

  useEffect(() => {
    configureEnrollmentCodeProvider(() => readGuestClass()?.enrollmentCode ?? null);
    return () => configureEnrollmentCodeProvider(null);
  }, []);

  // A revoked/expired code makes the stored class unusable: clear it so the
  // class gate asks for a current code instead of leaving dead content views.
  useEffect(() => {
    const onInvalid = () => {
      clearAllAssignmentPasswords();
      clearGuestClass();
    };
    window.addEventListener(ENROLLMENT_INVALID_EVENT, onInvalid);
    return () => window.removeEventListener(ENROLLMENT_INVALID_EVENT, onInvalid);
  }, []);

  // Register the offline shell cache once; guest downloads live in IndexedDB.
  useEffect(() => {
    if (process.env.NODE_ENV !== 'production') return;
    if (!('serviceWorker' in navigator)) return;
    navigator.serviceWorker.register('/sw.js').catch(() => {
      // Offline support is progressive; the app still works online.
    });
  }, []);

  useEffect(
    () =>
      subscribeGuestClass(() => {
        // A new class changes every class-scoped answer. Drop cached catalog,
        // quiz, attempt and guest data rather than showing another class's rows.
        clearAllAssignmentPasswords();
        queryClient.removeQueries({ queryKey: ['catalog'] });
        queryClient.removeQueries({ queryKey: ['quiz'] });
        queryClient.removeQueries({ queryKey: ['guest'] });
        queryClient.invalidateQueries({ queryKey: ['catalog'] });
      }),
    [queryClient],
  );

  return null;
}
