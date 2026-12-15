import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Alert, Pressable, Switch, Text, View } from 'react-native';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { AppText } from '@/components/ui/text';
import {
  checkForUpdates,
  currentVersionLabel,
  downloadAndInstallUpdate,
  openInstallPermissionSettings,
} from '@/features/app-update/app-update-manager';
import { useAppUpdate } from '@/features/app-update/use-app-update';
import { useThemeColors } from '@/hooks/use-theme-colors';
import { formatBytes } from '@/lib/app-update-logic';
import {
  getEffectiveServerConfig,
  readUpdatesEnabled,
  saveUpdatesEnabled,
} from '@/lib/server-config-storage';
import { ServerUrlForm } from './server-url-form';

/**
 * Settings card for app updates and the server URL.
 *
 * - "Automatic App Updates" switch, default OFF. When ON, the app makes
 *   exactly one update check per startup and never polls.
 * - Manual "Check for updates" always works, regardless of the switch.
 * - One server URL only (API, login, and updates share it). The form in
 *   server-url-form.tsx tests the new URL directly and saves it only after
 *   the new server confirms it. On a URL change here, cached server data
 *   is dropped so old-server rows can never show as new-server data.
 */
export function AppUpdatesCard() {
  const colors = useThemeColors();
  const update = useAppUpdate();
  const queryClient = useQueryClient();
  const [autoEnabled, setAutoEnabled] = useState<boolean>(readUpdatesEnabled());
  const [checking, setChecking] = useState(false);
  const [installing, setInstalling] = useState(false);

  const currentUrl = getEffectiveServerConfig()?.apiBaseUrl ?? '';

  const onToggleAuto = (value: boolean) => {
    setAutoEnabled(value);
    saveUpdatesEnabled(value);
    if (value) {
      // Turning it on runs the same single startup check immediately, once.
      void checkForUpdates({ manual: true });
    }
  };

  const onServerUrlChanged = () => {
    // The http client now points at the new server. Drop every cached
    // server row (old-server data must not bleed into the new server view),
    // then refetch against the new URL.
    queryClient.removeQueries();
    void queryClient.invalidateQueries();
  };

  const onCheckNow = async () => {
    setChecking(true);
    try {
      await checkForUpdates({ manual: true });
    } finally {
      setChecking(false);
    }
  };

  const onInstall = async () => {
    setInstalling(true);
    try {
      await downloadAndInstallUpdate();
    } catch (error) {
      const message = error instanceof Error ? error.message : 'The update could not be installed.';
      Alert.alert('App update', message, [
        { text: 'Not now', style: 'cancel' },
        {
          text: 'Open install settings',
          onPress: () => {
            void openInstallPermissionSettings().catch(() => undefined);
          },
        },
      ]);
    } finally {
      setInstalling(false);
    }
  };

  const release = update.release;
  const statusText = (() => {
    switch (update.phase) {
      case 'checking':
        return 'Checking the update server…';
      case 'up-to-date':
        return 'You are on the latest version.';
      case 'available':
        return release
          ? `Version ${release.version} is available (${formatBytes(release.apk.size)}).`
          : 'An update is available.';
      case 'downloading':
        return `Downloading… ${Math.round(update.progress * 100)}%`;
      case 'installing':
        return 'Opening the Android installer…';
      case 'error':
        return update.manual
          ? (update.message ?? 'The update check failed.')
          : 'Could not check for updates.';
      default:
        return 'Not checked yet.';
    }
  })();

  return (
    <Card className="p-4">
      <AppText variant="label">App updates</AppText>

      <Pressable
        accessibilityRole="switch"
        accessibilityState={{ checked: autoEnabled }}
        accessibilityLabel="Automatic App Updates"
        onPress={() => onToggleAuto(!autoEnabled)}
        className="flex-row items-center gap-3 py-3"
      >
        <View className="flex-1">
          <AppText className="text-sm font-medium">Automatic App Updates</AppText>
          <AppText variant="caption">
            Off by default. When on, the app checks once at startup. It never checks in the
            background.
          </AppText>
        </View>
        <Switch
          value={autoEnabled}
          onValueChange={onToggleAuto}
          trackColor={{ false: colors.border, true: colors.primary }}
          thumbColor={autoEnabled ? colors.primaryForeground : colors.surface}
        />
      </Pressable>

      <View className="gap-1 pb-1">
        <AppText variant="caption">Current version: {currentVersionLabel()}</AppText>
        <AppText variant="caption">{statusText}</AppText>
        {update.phase === 'error' && update.message ? (
          <Text className="text-xs text-destructive">{update.message}</Text>
        ) : null}
      </View>

      <View className="gap-2">
        <Button
          label={checking ? 'Checking…' : 'Check for updates'}
          variant="secondary"
          fullWidth
          loading={checking}
          onPress={() => void onCheckNow()}
        />
        {update.phase === 'available' && release ? (
          <Button
            label={
              installing
                ? 'Installing…'
                : update.decision === 'force'
                  ? `Download and install ${release.version} (required)`
                  : `Download and install ${release.version}`
            }
            fullWidth
            loading={installing}
            onPress={() => void onInstall()}
          />
        ) : null}
      </View>

      <View className="mt-4 gap-2">
        <AppText variant="label">Server</AppText>
        <AppText variant="caption">
          One URL for login, data, and updates. It is saved on this device, so a changed server
          address needs no rebuild.
        </AppText>
        <ServerUrlForm initialUrl={currentUrl} onChanged={onServerUrlChanged} />
      </View>
    </Card>
  );
}
