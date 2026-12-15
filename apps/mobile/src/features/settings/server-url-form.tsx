import { useState } from 'react';
import { View } from 'react-native';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/input';
import { AppText } from '@/components/ui/text';
import { verifyServerUrl } from '@/lib/server-check';
import { validateServerConfig } from '@/lib/server-config';
import {
  getBakedInApiBaseUrl,
  resetServerConfigToDefaults,
  saveAndApplyServerConfig,
} from '@/lib/server-config-storage';

/**
 * The one server URL form, used on the first-run setup screen and in
 * Settings.
 *
 * Save order is strict:
 * 1. Check the typed URL format locally.
 * 2. Send a test request directly to that NEW URL only (never to the old
 *    saved URL, never through the configured http client).
 * 3. Save and apply the URL only after the new server confirms it, and
 *    only after the saved value is read back from storage.
 * A rejected URL is never saved. There is no "save anyway" path.
 */
export function ServerUrlForm({
  initialUrl,
  onChanged,
}: {
  initialUrl?: string;
  onChanged?: () => void;
}) {
  const [value, setValue] = useState(initialUrl ?? '');
  const [testing, setTesting] = useState(false);
  const [error, setError] = useState('');
  const [note, setNote] = useState<string | null>(null);

  const onCheckAndSave = async () => {
    if (testing) return;
    setError('');
    setNote(null);

    const result = validateServerConfig(value);
    if (!result.ok || !result.value) {
      setError(result.message ?? 'That server URL is not valid.');
      return;
    }

    setTesting(true);
    try {
      // Direct fetch to the new URL only. See server-check.ts.
      const check = await verifyServerUrl(result.value.apiBaseUrl);
      if (!check.ok) {
        setError(check.message);
        return;
      }
      const saved = saveAndApplyServerConfig(result.value);
      setValue(saved.apiBaseUrl);
      setNote('The new server confirmed this URL. It is saved on this device.');
      onChanged?.();
    } catch (cause) {
      setError(
        cause instanceof Error && cause.message
          ? cause.message
          : 'The URL could not be saved on this device. Try again.',
      );
    } finally {
      setTesting(false);
    }
  };

  const onReset = () => {
    if (testing) return;
    setError('');
    setNote(null);
    const defaults = resetServerConfigToDefaults();
    if (defaults) {
      setValue(defaults.apiBaseUrl);
      setNote('Reset to the URL built into this app version.');
      onChanged?.();
      return;
    }
    // No valid built-in URL. The cleared state shows the setup screen at
    // boot; here the field is ready for a correct URL.
    setValue(getBakedInApiBaseUrl() ?? '');
    setError(
      'There is no built-in URL to reset to. Type the correct server URL, then tap Check and save.',
    );
  };

  return (
    <View className="gap-3">
      <Field
        label="Server URL"
        value={value}
        onChangeText={(text) => {
          setValue(text);
          setError('');
          setNote(null);
        }}
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="url"
        inputMode="url"
        placeholder="https://your-server.example/api"
        hint="One URL for login, data, and updates. If you paste only the host, the app adds /api."
        error={error || undefined}
        editable={!testing}
        returnKeyType="go"
        onSubmitEditing={() => void onCheckAndSave()}
      />

      <AppText variant="caption">
        The app contacts only the new URL. It saves the URL only if the new server answers
        correctly.
      </AppText>

      {note ? <AppText variant="caption">{note}</AppText> : null}

      <View className="flex-row gap-2">
        <Button
          label={testing ? 'Checking new server…' : 'Check and save server URL'}
          className="flex-1"
          loading={testing}
          disabled={testing}
          onPress={() => void onCheckAndSave()}
        />
        <Button
          label="Reset"
          variant="secondary"
          className="flex-1"
          disabled={testing}
          onPress={onReset}
        />
      </View>
    </View>
  );
}
