'use client';

import { QueryClientProvider } from '@tanstack/react-query';
import { createQueryClient } from 'app-frontend/query';
import { useEffect, useState } from 'react';
import { OAuthCallback } from '@/components/oauth-callback';
import { ThemeProvider } from '@/components/theme-provider';
import { ToastProvider } from '@/components/toast-provider';
import { StudentAccessRuntime } from '@/lib/student/access-runtime';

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
          <StudentAccessRuntime />
          {showOAuthCallback && <OAuthCallback />}
          {children}
        </ToastProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );
}
