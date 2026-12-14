import '../../global.css';

import { registerMobileAdapters } from '@/lib/adapters/register';

// Registered in the module body so no query or request can run before the
// native adapters and API base URL are in place.
registerMobileAdapters();

import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect } from 'react';
import { AccessRuntime } from '@/features/access/access-runtime';
import { ClassGate } from '@/features/access/class-gate';
import { AppUpdateBanner } from '@/features/app-update/app-update-banner';
import { AppProviders } from '@/providers/app-providers';

SplashScreen.preventAutoHideAsync().catch(() => {
  // The splash may already be hidden during fast refresh.
});

export default function RootLayout() {
  useEffect(() => {
    void SplashScreen.hideAsync();
  }, []);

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
