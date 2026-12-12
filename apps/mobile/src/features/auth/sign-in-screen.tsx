import { Ionicons } from '@expo/vector-icons';
import { useQueryClient } from '@tanstack/react-query';
import { AUTH_QUERY_KEY, clearUserScopedQueries } from 'app-frontend';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { LegalConsentCheckbox } from '@/components/ui/legal-consent';
import { Screen, ScreenHeader } from '@/components/ui/screen';
import { AppText } from '@/components/ui/text';
import { useStudentAccess } from '@/hooks/use-student-access';
import { useThemeColors } from '@/hooks/use-theme-colors';
import { hasAcceptedLegal } from '@/lib/legal';
import { beginNativeGoogleSignIn } from './native-sign-in';

/**
 * Student sign-in. Guests keep practising with a class code; a signed-in
 * account unlocks graded tests and assignments, which are recorded
 * server-side against the account.
 */
export function SignInScreen() {
  const router = useRouter();
  const colors = useThemeColors();
  const access = useStudentAccess();
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [legalAccepted, setLegalAccepted] = useState(hasAcceptedLegal);
  const [legalError, setLegalError] = useState('');

  const signIn = async () => {
    if (busy) return;
    if (!legalAccepted) {
      setLegalError('Please tick the box to agree to the Terms and Conditions and Privacy Policy.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const result = await beginNativeGoogleSignIn();
      if (result.status === 'signed-in') {
        // Seed the profile instead of invalidating ['auth']: invalidating
        // refetches /auth/me immediately, and any transient 401 there used
        // to clear the just-saved session and bounce the user to login.
        clearUserScopedQueries(queryClient, { preserveCurrentProfile: true });
        queryClient.setQueryData([...AUTH_QUERY_KEY, 'me'], result.profile);
        // After Google sign-in, take the user to the enrollment/class step.
        router.replace('/');
      } else if (result.status === 'cancelled') {
        // Some Android browsers deliver the callback as a deep link (handled by
        // /auth/callback) while the auth session reports "dismiss". If the
        // session is already stored, treat it as success instead of looping.
        const { authAdapter } = await import('app-frontend');
        if (await authAdapter.getProfile()) {
          router.replace('/');
        } else {
          setError('Sign-in was cancelled.');
        }
      } else {
        setError(result.message);
      }
    } catch (cause) {
      setError(
        cause instanceof Error && cause.message
          ? cause.message
          : 'Google sign-in could not be completed. Check your connection and try again.',
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen>
      <ScreenHeader title="Sign in" onBack={() => router.back()} />
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerClassName="gap-3 px-4 pb-16 pt-1"
        keyboardShouldPersistTaps="handled"
      >
        {access.signedIn ? (
          <EmptyState
            icon={<Ionicons name="checkmark-circle" size={24} color={colors.success} />}
            title="You are signed in"
            description={access.profile?.email ?? undefined}
            action={
              <Button label="Back to settings" variant="secondary" onPress={() => router.back()} />
            }
          />
        ) : (
          <>
            <Card className="p-5">
              <View className="h-12 w-12 items-center justify-center rounded-2xl bg-primary-soft">
                <Ionicons name="shield-checkmark" size={24} color={colors.primary} />
              </View>
              <AppText variant="heading" className="mt-4">
                Continue with Google
              </AppText>
              <AppText variant="caption" className="mt-1.5 leading-5">
                Graded tests, assignments and your progress are tied to your account. Practice stays
                open without one — you can keep studying with your class code.
              </AppText>
              <Button
                label={busy ? 'Opening Google sign-in…' : 'Continue with Google'}
                size="lg"
                fullWidth
                className="mt-5"
                loading={busy}
                disabled={busy || !legalAccepted}
                onPress={signIn}
                icon={<Ionicons name="logo-google" size={18} color={colors.primaryForeground} />}
              />
              <View className="mt-3">
                <LegalConsentCheckbox
                  checked={legalAccepted}
                  error={legalError}
                  onCheckedChange={(checked) => {
                    setLegalAccepted(checked);
                    if (checked) setLegalError('');
                  }}
                />
              </View>
              {error ? (
                <AppText className="mt-3 rounded-xl bg-destructive-soft px-3 py-2 text-xs text-destructive">
                  {error}
                </AppText>
              ) : null}
            </Card>
            <AppText variant="caption" className="px-1 text-center leading-5">
              Google opens in your browser and returns you here automatically. Your session stays on
              this device.
            </AppText>
          </>
        )}
      </ScrollView>
    </Screen>
  );
}
