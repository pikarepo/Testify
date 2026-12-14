import { Ionicons } from '@expo/vector-icons';
import { type ThemeMode, useLogout, useTheme } from 'app-frontend';
import Constants from 'expo-constants';
import { useRouter } from 'expo-router';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Screen, ScreenHeader } from '@/components/ui/screen';
import { AppText } from '@/components/ui/text';
import { useStudentAccess } from '@/hooks/use-student-access';
import { useThemeColors } from '@/hooks/use-theme-colors';
import { initialsOf } from '@/lib/format';
import { clearGuestClass } from '@/lib/guest-class';
import { AppUpdatesCard } from './app-updates-card';

function Row({
  icon,
  title,
  description,
  action,
}: {
  icon: React.ComponentProps<typeof Ionicons>['name'];
  title: string;
  description?: string;
  action?: React.ReactNode;
}) {
  const colors = useThemeColors();
  return (
    <View className="flex-row items-center gap-3 py-3">
      <View className="h-9 w-9 items-center justify-center rounded-full bg-surface-muted">
        <Ionicons name={icon} size={16} color={colors.mutedForeground} />
      </View>
      <View className="flex-1">
        <AppText className="text-sm font-medium" numberOfLines={1}>
          {title}
        </AppText>
        {description ? (
          <AppText variant="caption" numberOfLines={1}>
            {description}
          </AppText>
        ) : null}
      </View>
      {action}
    </View>
  );
}

const THEME_OPTIONS: ReadonlyArray<{
  mode: ThemeMode;
  label: string;
  icon: React.ComponentProps<typeof Ionicons>['name'];
}> = [
  { mode: 'light', label: 'Light', icon: 'sunny-outline' },
  { mode: 'dark', label: 'Dark', icon: 'moon-outline' },
  { mode: 'system', label: 'System', icon: 'phone-portrait-outline' },
];

function AppearanceCard() {
  const { mode, setMode } = useTheme();
  const colors = useThemeColors();

  return (
    <Card className="p-4">
      <AppText variant="label">Appearance</AppText>
      <View className="mt-3 flex-row gap-2">
        {THEME_OPTIONS.map((option) => {
          const active = mode === option.mode;
          return (
            <Pressable
              key={option.mode}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              accessibilityLabel={`${option.label} theme`}
              onPress={() => setMode(option.mode)}
              className={`flex-1 flex-row items-center justify-center gap-1.5 rounded-xl border px-3 py-2.5 ${
                active ? 'border-primary bg-primary-soft' : 'border-border bg-surface-muted'
              }`}
            >
              <Ionicons
                name={option.icon}
                size={15}
                color={active ? colors.primary : colors.mutedForeground}
              />
              <AppText
                className={`text-xs font-semibold ${
                  active ? 'text-primary' : 'text-muted-foreground'
                }`}
              >
                {option.label}
              </AppText>
            </Pressable>
          );
        })}
      </View>
    </Card>
  );
}

export function SettingsScreen() {
  const router = useRouter();
  const colors = useThemeColors();
  const access = useStudentAccess();
  const logout = useLogout();

  const version = Constants.expoConfig?.version ?? '1.0.0';
  const profile = access.profile;

  return (
    <Screen>
      <ScreenHeader title="Settings" />
      <ScrollView contentContainerClassName="gap-3 px-4 pb-28 pt-1">
        <Card className="items-center p-5">
          <View className="h-16 w-16 items-center justify-center rounded-full bg-primary">
            <AppText className="text-lg font-semibold text-primary-foreground">
              {profile ? initialsOf(profile.fullName) : 'G'}
            </AppText>
          </View>
          <AppText className="mt-3 text-base font-semibold" numberOfLines={1}>
            {profile?.fullName?.trim() || 'Guest student'}
          </AppText>
          <AppText variant="caption" className="mt-0.5" numberOfLines={1}>
            {profile?.email ?? 'Studying without an account'}
          </AppText>
          <View className="mt-2">
            <Badge
              label={access.isAdmin ? 'Administrator' : access.signedIn ? 'Student' : 'Guest'}
              tone={access.signedIn ? 'primary' : 'neutral'}
            />
          </View>
        </Card>

        <AppearanceCard />

        <AppUpdatesCard />

        <Card className="px-4">
          <View className="pt-1">
            <AppText variant="label">Class</AppText>
          </View>
          <Row
            icon="school-outline"
            title={
              access.className ?? (access.signedIn ? 'Linked to your account' : 'No class yet')
            }
            description={access.guestClass ? `Code ${access.guestClass.enrollmentCode}` : undefined}
          />
          {access.isGuest && access.hasClass ? (
            <View className="pb-3">
              <Button
                label="Change class"
                variant="secondary"
                fullWidth
                onPress={() => clearGuestClass()}
                icon={<Ionicons name="swap-horizontal" size={16} color={colors.foreground} />}
              />
            </View>
          ) : null}
        </Card>

        <Card className="px-4">
          <View className="pt-1">
            <AppText variant="label">Account</AppText>
          </View>
          {access.signedIn ? (
            <View className="pb-3">
              <Button
                label={logout.isPending ? 'Signing out…' : 'Sign out'}
                variant="secondary"
                fullWidth
                loading={logout.isPending}
                onPress={() => logout.mutate()}
                icon={<Ionicons name="log-out-outline" size={16} color={colors.foreground} />}
              />
            </View>
          ) : (
            <View className="gap-3 pb-3">
              <Row
                icon="person-outline"
                title="Guest mode"
                description="Your class code is stored on this device only."
              />
              <Button
                label="Sign in with Google"
                fullWidth
                onPress={() => router.push('/sign-in')}
                icon={<Ionicons name="logo-google" size={16} color={colors.primaryForeground} />}
              />
            </View>
          )}
        </Card>

        <Card className="px-4">
          <View className="pt-1">
            <AppText variant="label">About</AppText>
          </View>
          <Row icon="information-circle-outline" title="Version" description={version} />
          <Row icon="phone-portrait-outline" title="Platform" description="Android" />
          <Pressable
            accessibilityRole="link"
            accessibilityLabel="Read the Terms and Conditions"
            onPress={() => router.push('/terms')}
            className="flex-row items-center gap-3 py-3"
          >
            <View className="h-9 w-9 items-center justify-center rounded-full bg-surface-muted">
              <Ionicons name="document-text-outline" size={16} color={colors.mutedForeground} />
            </View>
            <View className="flex-1">
              <AppText className="text-sm font-medium">Terms and Conditions</AppText>
            </View>
            <Ionicons name="chevron-forward" size={16} color={colors.mutedForeground} />
          </Pressable>
          <Pressable
            accessibilityRole="link"
            accessibilityLabel="Read the Privacy Policy"
            onPress={() => router.push('/privacy')}
            className="flex-row items-center gap-3 py-3"
          >
            <View className="h-9 w-9 items-center justify-center rounded-full bg-surface-muted">
              <Ionicons name="lock-closed-outline" size={16} color={colors.mutedForeground} />
            </View>
            <View className="flex-1">
              <AppText className="text-sm font-medium">Privacy Policy</AppText>
            </View>
            <Ionicons name="chevron-forward" size={16} color={colors.mutedForeground} />
          </Pressable>
          <View className="px-1 pb-4 pt-1">
            <Text className="text-xs leading-5 text-muted-foreground">
              By continuing to use this service, you agree to our{' '}
              <Text
                accessibilityRole="link"
                accessibilityLabel="Read the Terms and Conditions"
                style={{ color: colors.primary }}
                className="font-semibold underline"
                onPress={() => router.push('/terms')}
              >
                Terms and Conditions
              </Text>{' '}
              and{' '}
              <Text
                accessibilityRole="link"
                accessibilityLabel="Read the Privacy Policy"
                style={{ color: colors.primary }}
                className="font-semibold underline"
                onPress={() => router.push('/privacy')}
              >
                Privacy Policy
              </Text>
              .
            </Text>
          </View>
        </Card>
      </ScrollView>
    </Screen>
  );
}
