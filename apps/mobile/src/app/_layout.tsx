import '../../global.css';

import { registerMobileAdapters } from '@/lib/adapters/register';

// Registered in the module body so no query or request can run before the
// native adapters and API base URL are in place. Registration never throws:
// with no valid URL the config stays null and the setup screen below shows.
registerMobileAdapters();

import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect, useSyncExternalStore } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AccessRuntime } from '@/features/access/access-runtime';
import { ClassGate } from '@/features/access/class-gate';
import { AppUpdateBanner } from '@/features/app-update/app-update-banner';
import { ServerSetupScreen } from '@/features/settings/server-setup-screen';
import type { ServerConfig } from '@/lib/server-config';
import { getServerConfigSnapshot, subscribeServerConfig } from '@/lib/server-config-storage';
import { AppProviders } from '@/providers/app-providers';
import { ThemeProvider } from '@/providers/theme-provider';

SplashScreen.preventAutoHideAsync().catch(() => {
  // The splash may already be hidden during fast refresh.
});

function getServerConfigServerSnapshot(): ServerConfig | null {
  return null;
}

export default function RootLayout() {
  // Re-renders when a URL is saved, applied, or reset. A saved URL from a
  // previous launch is read at registration, so it survives reboot.
  const config = useSyncExternalStore(
    subscribeServerConfig,
    getServerConfigSnapshot,
    getServerConfigServerSnapshot,
  );

  useEffect(() => {
    void SplashScreen.hideAsync();
  }, []);

  if (!config) {
    // No working server URL. Show setup only: no QueryClient and no data
    // providers are mounted, so no request can fire to an old or default
    // URL while the user fixes the address.
    return (
      <SafeAreaProvider>
        <ThemeProvider>
          <ServerSetupScreen />
        </ThemeProvider>
      </SafeAreaProvider>
    );
  }

  return (
    <AppProviders>
      <AccessRuntime />
      <AppUpdateBanner />
      <ClassGate>
        <Stack screenOptions={{ headerShown: false }} />
      </ClassGate>
    </AppProviders>
  );
}
