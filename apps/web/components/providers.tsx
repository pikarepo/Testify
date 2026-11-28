"use client";

import { createQueryClient } from "app-frontend";
import { QueryClientProvider } from "@tanstack/react-query";
import { useState } from "react";
import { ClassSelector } from "@/components/class-selector";
import { OAuthCallback } from "@/components/oauth-callback";
import { ThemeProvider } from "@/components/theme-provider";
import { ToastProvider } from "@/components/toast-provider";

export function Providers({ children }: { children: React.ReactNode }) {
  // One client per mounted provider. Creating it in state (instead of at module
  // scope) keeps the cache stable across HMR and avoids sharing it between
  // separate React roots.
  const [queryClient] = useState(createQueryClient);

  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <ToastProvider>
          <OAuthCallback />
          <ClassSelector />
          {children}
        </ToastProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );
}
