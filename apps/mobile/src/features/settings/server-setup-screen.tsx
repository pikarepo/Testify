import { Ionicons } from '@expo/vector-icons';
import { KeyboardAvoidingView, Platform, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppText } from '@/components/ui/text';
import { useThemeColors } from '@/hooks/use-theme-colors';
import { ServerUrlForm } from './server-url-form';

/**
 * Shown at boot when the app has no working server URL (no saved URL and no
 * valid built-in URL). The user types the one correct server URL here. The
 * form tests the new URL directly and saves it only after the new server
 * confirms it. On success the config notifies the root layout, which then
 * mounts the normal app. No data request fires while this screen is shown.
 */
export function ServerSetupScreen() {
  const colors = useThemeColors();
  const insets = useSafeAreaInsets();

  return (
    <KeyboardAvoidingView
      className="flex-1 bg-background"
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={{ paddingTop: insets.top, paddingBottom: insets.bottom }}
    >
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerClassName="flex-grow justify-center px-6 py-10"
      >
        <View className="items-center">
          <View className="h-14 w-14 items-center justify-center rounded-2xl bg-primary-soft">
            <Ionicons name="information-circle-outline" size={26} color={colors.primary} />
          </View>
          <AppText variant="display" className="mt-4 text-center">
            Connect to server
          </AppText>
          <AppText variant="caption" className="mt-2 text-center leading-5">
            This app has no working server URL. Type the one server URL from your server provider.
            The app checks the new URL only. It saves the URL only if the new server answers
            correctly.
          </AppText>
        </View>

        <View className="mt-8">
          <ServerUrlForm />
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
