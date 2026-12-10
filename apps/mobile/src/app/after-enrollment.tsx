import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { View } from 'react-native';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Screen } from '@/components/ui/screen';
import { AppText } from '@/components/ui/text';
import { useThemeColors } from '@/hooks/use-theme-colors';

export default function AfterEnrollmentRoute() {
  const router = useRouter();
  const colors = useThemeColors();

  return (
    <Screen>
      <View className="flex-1 justify-center px-5">
        <Card className="p-5">
          <View className="h-12 w-12 items-center justify-center rounded-2xl bg-primary-soft">
            <Ionicons name="checkmark-circle" size={24} color={colors.primary} />
          </View>
          <AppText variant="heading" className="mt-4">
            Class connected
          </AppText>
          <AppText variant="caption" className="mt-1.5 leading-5">
            You can start studying now. Sign in with Google if you want your progress saved to your account.
          </AppText>

          <Button
            label="Continue to app"
            size="lg"
            fullWidth
            className="mt-5"
            onPress={() => router.replace('/(tabs)')}
            icon={<Ionicons name="arrow-forward" size={18} color={colors.primaryForeground} />}
          />
          <Button
            label="Sign in with Google"
            variant="secondary"
            size="lg"
            fullWidth
            className="mt-3"
            onPress={() => router.push('/sign-in')}
            icon={<Ionicons name="logo-google" size={18} color={colors.foreground} />}
          />
        </Card>
      </View>
    </Screen>
  );
}
