import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { AppText } from '@/components/ui/text';
import { formatBytes } from '@/lib/app-update-logic';
import { checkForUpdatesOnStartup } from './app-update-manager';
import { useAppUpdate } from './use-app-update';

/**
 * Startup update UI.
 *
 * On mount it starts the single startup check. That check makes zero
 * network requests when "Automatic App Updates" is off (the default), and
 * at most one request when it is on. There is no polling and no retry loop.
 *
 * When a release is available it shows a dismissible banner. "Later" hides
 * it for this run only; the update stays available in Settings.
 */
export function AppUpdateBanner() {
  const router = useRouter();
  const update = useAppUpdate();
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    void checkForUpdatesOnStartup();
  }, []);

  if (dismissed || update.phase !== 'available' || !update.release) return null;

  const release = update.release;
  const force = update.decision === 'force';

  return (
    <View className="absolute inset-x-4 bottom-24 z-50 rounded-2xl border border-border bg-surface p-4 shadow-lg">
      <AppText className="text-sm font-semibold">
        {force ? 'An important update is ready' : 'Update available'}
      </AppText>
      <AppText variant="caption" className="mt-1">
        Version {release.version} ({formatBytes(release.apk.size)}) is ready to install.
        {force ? ' Your current version is no longer supported.' : ''}
      </AppText>
      <View className="mt-3 flex-row gap-2">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="View and install the update in Settings"
          onPress={() => router.push('/settings')}
          className="flex-1 items-center justify-center rounded-xl bg-primary px-4 py-3"
        >
          <AppText className="text-sm font-semibold text-primary-foreground">View update</AppText>
        </Pressable>
        {!force ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Dismiss the update banner"
            onPress={() => setDismissed(true)}
            className="flex-1 items-center justify-center rounded-xl bg-surface-muted px-4 py-3"
          >
            <AppText className="text-sm font-semibold">Later</AppText>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}
