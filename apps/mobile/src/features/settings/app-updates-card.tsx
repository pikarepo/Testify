import { useState } from 'react';
import { Alert, Pressable, Switch, Text, TextInput, View } from 'react-native';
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
import { type ServerConfig, validateServerConfig } from '@/lib/server-config';
import {
  applyServerConfig,
  getEffectiveServerConfig,
  readPersistedServerConfig,
  readUpdatesEnabled,
  resetServerConfigToDefaults,
  saveServerConfig,
  saveUpdatesEnabled,
} from '@/lib/server-config-storage';

/**
 * Settings card for app updates and server URLs.
 *
 * - "Automatic App Updates" switch, default OFF. When ON, the app makes
 *   exactly one update check per startup and never polls.
 * - Manual "Check for updates" always works, regardless of the switch.
 * - Server URL fields (API, auth, update origins) are persisted on the
 *   device, so a server domain change needs no rebuild.
 */
export function AppUpdatesCard() {
  const colors = useThemeColors();
  const update = useAppUpdate();
  const [autoEnabled, setAutoEnabled] = useState<boolean>(readUpdatesEnabled());
  const [checking, setChecking] = useState(false);
  const [installing, setInstalling] = useState(false);

  const effective: ServerConfig | null = getEffectiveServerConfig() ?? readPersistedServerConfig();
  const [apiUrl, setApiUrl] = useState(effective?.apiBaseUrl ?? '');
  const [authUrl, setAuthUrl] = useState(effective?.authBaseUrl ?? '');
  const [updateUrl, setUpdateUrl] = useState(effective?.updateBaseUrl ?? '');
  const [savedNote, setSavedNote] = useState<string | null>(null);

  const onToggleAuto = (value: boolean) => {
    setAutoEnabled(value);
    saveUpdatesEnabled(value);
    if (value) {
      // Turning it on runs the same single startup check immediately, once.
      void checkForUpdates({ manual: true });
    }
  };

  const onSaveUrls = () => {
    const result = validateServerConfig({
      apiBaseUrl: apiUrl,
      authBaseUrl: authUrl,
      updateBaseUrl: updateUrl,
    });
    if (!result.ok || !result.value) {
      Alert.alert('Server URLs', result.message ?? 'The server URLs are not valid.');
      return;
    }
    saveServerConfig(result.value);
    applyServerConfig(result.value);
    setSavedNote('Saved. New requests use these URLs right away.');
  };

  const onResetUrls = () => {
    try {
      const defaults = resetServerConfigToDefaults();
      setApiUrl(defaults.apiBaseUrl);
      setAuthUrl(defaults.authBaseUrl);
      setUpdateUrl(defaults.updateBaseUrl);
      setSavedNote('Reset to the URLs built into this app version.');
    } catch (error) {
      Alert.alert(
        'Server URLs',
        error instanceof Error ? error.message : 'The server URLs could not be reset.',
      );
    }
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

  const inputClassName =
    'h-12 rounded-xl border border-border bg-surface-muted px-3 text-sm text-foreground';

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
          These URLs are saved on this device. Changing them takes effect right away, with no
          rebuild. Leave Auth and Update empty to use the API host.
        </AppText>

        <TextInput
          value={apiUrl}
          onChangeText={setApiUrl}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
          placeholder="https://your-server.example/api"
          placeholderTextColor={colors.mutedForeground}
          accessibilityLabel="API URL"
          className={inputClassName}
        />
        <TextInput
          value={authUrl}
          onChangeText={setAuthUrl}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
          placeholder="Auth URL (optional)"
          placeholderTextColor={colors.mutedForeground}
          accessibilityLabel="Auth URL"
          className={inputClassName}
        />
        <TextInput
          value={updateUrl}
          onChangeText={setUpdateUrl}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
          placeholder="Update URL (optional)"
          placeholderTextColor={colors.mutedForeground}
          accessibilityLabel="Update URL"
          className={inputClassName}
        />

        {savedNote ? <AppText variant="caption">{savedNote}</AppText> : null}

        <View className="flex-row gap-2">
          <Button label="Save server URLs" className="flex-1" onPress={onSaveUrls} />
          <Button label="Reset" variant="secondary" className="flex-1" onPress={onResetUrls} />
        </View>
      </View>
    </Card>
  );
}
