'use client';

import { QueryClientProvider } from '@tanstack/react-query';
import { createQueryClient } from 'app-frontend';
import { useState } from 'react';
import { OAuthCallback } from '@/components/oauth-callback';
import { ThemeProvider } from '@/components/theme-provider';
import { ToastProvider } from '@/components/toast-provider';
import { AppMotionConfig } from '@/components/ui/motion';
import { StudentAccessRuntime } from '@/lib/student/access-runtime';

export function Providers({ children }: { children: React.ReactNode }) {
  // One client per mounted provider. Creating it in state (instead of at module
  // scope) keeps the cache stable across HMR and avoids sharing it between
  // separate React roots.
  const [queryClient] = useState(createQueryClient);

  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <AppMotionConfig>
          <ToastProvider>
            <StudentAccessRuntime />
            <OAuthCallback />
            {children}
          </ToastProvider>
        </AppMotionConfig>
      </ThemeProvider>
    </QueryClientProvider>
  );
}
