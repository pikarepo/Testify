'use client';

import { QueryClientProvider } from '@tanstack/react-query';
import { createQueryClient } from 'app-frontend/query';
import dynamic from 'next/dynamic';
import { useState } from 'react';
import { ThemeProvider } from '@/components/theme-provider';
import { ToastProvider } from '@/components/toast-provider';
import { StudentAccessRuntime } from '@/lib/student/access-runtime';

// OAuth completion only matters on the callback navigation (?auth=google or
// ?error=...). Skip the chunk entirely on every other page so phones do not
// pay its parse/eval cost at first paint.
const OAuthCallback = dynamic(
  () => {
    if (
      typeof window !== 'undefined' &&
      !/[?&](auth|error|error_code|error_description)=/.test(window.location.search)
    ) {
      return Promise.resolve({ default: () => null });
    }
    return import('@/components/oauth-callback').then((module) => module.OAuthCallback);
  },
  { ssr: false },
);

export function Providers({ children }: { children: React.ReactNode }) {
  // One client per mounted provider. Creating it in state (instead of at module
  // scope) keeps the cache stable across HMR and avoids sharing it between
  // separate React roots.
  const [queryClient] = useState(createQueryClient);

  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <ToastProvider>
          <StudentAccessRuntime />
          <OAuthCallback />
          {children}
        </ToastProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );
}
