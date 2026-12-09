import { QueryClientProvider } from '@tanstack/react-query';
import { queryClient } from 'app-frontend';
import { StatusBar } from 'expo-status-bar';
import { useColorScheme } from 'nativewind';
import type { ReactNode } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { ThemeProvider } from './theme-provider';

function ThemedStatusBar() {
  const { colorScheme } = useColorScheme();
  return <StatusBar style={colorScheme === 'dark' ? 'light' : 'dark'} />;
}

/** Global providers. Adapters are registered in the root layout module body. */
export function AppProviders({ children }: { children: ReactNode }) {
  return (
    <QueryClientProvider client={queryClient}>
      <SafeAreaProvider>
        <ThemeProvider>
          <ThemedStatusBar />
          {children}
        </ThemeProvider>
      </SafeAreaProvider>
    </QueryClientProvider>
  );
}
