import { useQueryClient } from '@tanstack/react-query';
import { subscribeEnrollmentInvalid } from 'app-frontend';
import { useEffect } from 'react';
import { clearGuestClass, subscribeGuestClass } from '@/lib/guest-class';

/**
 * Native twin of the web `StudentAccessRuntime`: when the server rejects a
 * stored enrollment code (403) the guest class is cleared so the class gate
 * asks for a current code, and when the class changes every class-scoped cache
 * is dropped instead of showing another class's rows.
 */
export function AccessRuntime() {
  const queryClient = useQueryClient();

  useEffect(() => subscribeEnrollmentInvalid(() => clearGuestClass()), []);

  useEffect(
    () =>
      subscribeGuestClass(() => {
        for (const queryKey of [['catalog'], ['quiz'], ['guest']] as const) {
          queryClient.removeQueries({ queryKey });
        }
        queryClient.invalidateQueries({ queryKey: ['catalog'] });
      }),
    [queryClient],
  );

  return null;
}
