import { Ionicons } from '@expo/vector-icons';
import { useQueryClient } from '@tanstack/react-query';
import {
  AUTH_QUERY_KEY,
  clearUserScopedQueries,
  useJoinEnrollmentCode,
  useVerifyEnrollmentCode,
} from 'app-frontend';
import { usePathname, useRouter } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/input';
import { LegalConsentCheckbox } from '@/components/ui/legal-consent';
import { AppText } from '@/components/ui/text';
import { beginNativeGoogleSignIn } from '@/features/auth/native-sign-in';
import { useStudentAccess } from '@/hooks/use-student-access';
import { useThemeColors } from '@/hooks/use-theme-colors';
import { guestClassFromAccess, saveGuestClass } from '@/lib/guest-class';
import { hasAcceptedLegal } from '@/lib/legal';

/**
 * First screen of the app: class access for both modes, side by side.
 *
 * A guest verifies an administrator-issued enrollment code and keeps the class
 * on this device; a signed-in student binds the same code to their account.
 * Signing in is offered on the same screen (not buried in Settings) because a
 * student can start as a guest and move to an account at any time.
 */
export function ClassGate({ children }: { children: React.ReactNode }) {
  const access = useStudentAccess();
  const colors = useThemeColors();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const pathname = usePathname();
  const verify = useVerifyEnrollmentCode();
  const join = useJoinEnrollmentCode();

  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [signingIn, setSigningIn] = useState(false);
  const [signInError, setSignInError] = useState('');
  // Terms/Privacy must be ticked before guest continue or Google sign-in.
  // Pre-ticked only when accepted on a previous launch (stored on device).
  const [legalAccepted, setLegalAccepted] = useState(hasAcceptedLegal);
  const [legalError, setLegalError] = useState('');
  const queryClient = useQueryClient();

  const visible = !access.loading && access.needsClass;
  const guest = access.isGuest;
  const pending = guest ? verify.isPending : join.isPending;

  // Allow auth callback/sign-in routes (and legal pages) to render without a class.
  const authRoute =
    pathname === '/sign-in' ||
    pathname === '/auth/callback' ||
    pathname === '/terms' ||
    pathname === '/privacy';
  if (access.loading && !authRoute) {
    return (
      <View className="flex-1 items-center justify-center bg-background">
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }
  if (!visible || authRoute) return children;

  const requireLegal = (): boolean => {
    if (legalAccepted) return true;
    setLegalError('Please tick the box to agree to the Terms and Conditions and Privacy Policy.');
    return false;
  };

  const submit = () => {
    const entered = code.trim();
    if (!entered || pending) return;
    if (!requireLegal()) return;
    setError('');
    const action = guest ? verify : join;
    action.mutate(entered, {
      onSuccess: (verified) => {
        if (guest) {
          saveGuestClass(guestClassFromAccess(verified, entered));
          setCode('');
          // Guests go straight to the app; Google sign-in stays available here
          // and in Settings for guests who later want an account.
          router.replace('/(tabs)');
          return;
        }
        setCode('');
        router.replace('/(tabs)');
      },
      onError: (cause) => {
        setError(
          cause instanceof Error ? cause.message : 'That enrollment code could not be verified.',
        );
      },
    });
  };

  // Start Google sign-in from this screen so a failure is reported where the
  // button was pressed instead of on a screen the user was pushed to.
  const signInWithGoogle = async () => {
    if (signingIn) return;
    if (!requireLegal()) return;
    setSigningIn(true);
    setSignInError('');
    try {
      const result = await beginNativeGoogleSignIn();
      if (result.status === 'signed-in') {
        // Seed instead of invalidating ['auth'] (see sign-in-screen): an
        // immediate /auth/me refetch 401 used to wipe the new session.
        clearUserScopedQueries(queryClient, { preserveCurrentProfile: true });
        queryClient.setQueryData([...AUTH_QUERY_KEY, 'me'], result.profile);
        return;
      }
      if (result.status === 'cancelled') {
        // Deep-link callback may have completed sign-in while the browser
        // session reported dismiss; don't show a false error/loop.
        const { authAdapter } = await import('app-frontend');
        if (await authAdapter.getProfile()) return;
      }
      setSignInError(result.status === 'cancelled' ? 'Sign-in was cancelled.' : result.message);
    } catch (cause) {
      setSignInError(
        cause instanceof Error && cause.message
          ? cause.message
          : 'Google sign-in could not be completed. Check your connection and try again.',
      );
    } finally {
      setSigningIn(false);
    }
  };

  return (
    <KeyboardAvoidingView
      className="flex-1 bg-background"
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={{ paddingTop: insets.top, paddingBottom: insets.bottom }}
    >
      <View className="flex-1 justify-center px-6">
        <View className="items-center">
          <View className="h-14 w-14 items-center justify-center rounded-2xl bg-primary-soft">
            <Ionicons name="school-outline" size={26} color={colors.primary} />
          </View>
          <AppText variant="display" className="mt-4 text-center">
            {guest ? 'Welcome to Go Quiz' : 'Join your class'}
          </AppText>
          <AppText variant="caption" className="mt-2 text-center leading-5">
            {guest
              ? 'Continue as a guest with your class code, or sign in with Google to save your progress to your account.'
              : 'Enter the class code from your instructor. We will link this class to your account.'}
          </AppText>
        </View>

        <View className="mt-8 gap-3">
          <Field
            label="Class enrollment code"
            value={code}
            onChangeText={(text) => {
              setCode(text.toUpperCase());
              setError('');
            }}
            placeholder="GQ-XXXX-XXXX"
            autoCapitalize="characters"
            autoCorrect={false}
            autoComplete="off"
            returnKeyType="go"
            onSubmitEditing={submit}
            editable={!pending}
            error={error || undefined}
            className="[&_input]:text-center"
          />
          <Button
            label={pending ? 'Checking…' : guest ? 'Continue as guest' : 'Join this class'}
            size="lg"
            fullWidth
            loading={pending}
            disabled={code.trim().length < 4 || !legalAccepted}
            onPress={submit}
            icon={
              !pending && guest ? (
                <Ionicons name="person-outline" size={18} color={colors.primaryForeground} />
              ) : undefined
            }
          />
          <LegalConsentCheckbox
            checked={legalAccepted}
            error={legalError}
            onCheckedChange={(checked) => {
              setLegalAccepted(checked);
              if (checked) setLegalError('');
            }}
          />
          <AppText variant="caption" className="text-center">
            Guest access uses your class enrollment code.
          </AppText>

          {guest ? (
            <View className="mt-4">
              <View className="flex-row items-center gap-3">
                <View className="h-px flex-1 bg-border" />
                <AppText variant="caption">or</AppText>
                <View className="h-px flex-1 bg-border" />
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ disabled: signingIn || !legalAccepted }}
                accessibilityLabel="Sign in with Google"
                disabled={signingIn || !legalAccepted}
                onPress={() => void signInWithGoogle()}
                className="mt-4 h-12 flex-row items-center justify-center gap-2 rounded-xl border border-border bg-surface active:opacity-80"
              >
                <Ionicons name="logo-google" size={16} color={colors.foreground} />
                <AppText className="text-sm font-semibold text-foreground">
                  {signingIn ? 'Opening Google sign-in…' : 'Sign in with Google'}
                </AppText>
              </Pressable>
              {signInError ? (
                <AppText className="mt-3 rounded-xl bg-destructive-soft px-3 py-2 text-xs text-destructive">
                  {signInError}
                </AppText>
              ) : (
                <AppText variant="caption" className="mt-2 text-center">
                  After Google sign-in, you will enter your class code.
                </AppText>
              )}
            </View>
          ) : null}
        </View>
      </View>
    </KeyboardAvoidingView>
  );
}
