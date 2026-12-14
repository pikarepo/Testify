'use client';

import { QueryClientProvider } from '@tanstack/react-query';
import { useAuthSessionSync } from 'app-frontend/auth';
import { createQueryClient } from 'app-frontend/query';
import { useState } from 'react';
import { OAuthCallback } from '@/components/oauth-callback';
import { OfflineBanner } from '@/components/offline-banner';
import { ThemeProvider } from '@/components/theme-provider';
import { ToastProvider } from '@/components/toast-provider';
import { StudentAccessRuntime } from '@/lib/student/access-runtime';

/** Keeps the session in step with another tab signing in or out. */
function AuthSessionSync() {
  useAuthSessionSync();
  return null;
}

export function Providers({ children }: { children: React.ReactNode }) {
  const [queryClient] = useState(createQueryClient);

  const [showOAuthCallback] = useState(() => {
    if (typeof window === 'undefined') return false;
    return /[?&](auth|error|error_code|error_description)=/.test(window.location.search);
  });

  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <ToastProvider>
          <OfflineBanner />
          <AuthSessionSync />
          <StudentAccessRuntime />
          {showOAuthCallback && <OAuthCallback />}
          {children}
        </ToastProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );
}
