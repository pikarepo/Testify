import { QueryClientProvider } from '@tanstack/react-query';
import { queryClient, useTheme } from 'app-frontend';
import { useAuthSessionSync } from 'app-frontend/auth';
import { StatusBar } from 'expo-status-bar';
import type { ReactNode } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { ThemeProvider } from './theme-provider';

function ThemedStatusBar() {
  const { resolved } = useTheme();
  return <StatusBar style={resolved === 'dark' ? 'light' : 'dark'} />;
}

/** Clears the session query when a request or another source signs the user out. */
function AuthSessionSync() {
  useAuthSessionSync();
  return null;
}

/** Global providers. Adapters are registered in the root layout module body. */
export function AppProviders({ children }: { children: ReactNode }) {
  return (
    <QueryClientProvider client={queryClient}>
      <SafeAreaProvider>
        <ThemeProvider>
          <ThemedStatusBar />
          <AuthSessionSync />
          {children}
        </ThemeProvider>
      </SafeAreaProvider>
    </QueryClientProvider>
  );
}
