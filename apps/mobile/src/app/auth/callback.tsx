import { useQueryClient } from '@tanstack/react-query';
import { AUTH_QUERY_KEY, clearUserScopedQueries } from 'app-frontend';
import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { AppText } from '@/components/ui/text';
import { exchangeHandoff, parseAuthCallbackUrl } from '@/features/auth/native-sign-in';

/**
 * OAuth deep-link target (`goquiz://auth/callback`).
 *
 * This is the fallback path when Android launches the app from the deep link
 * instead of returning the URL to `openAuthSessionAsync` (Chrome Custom Tab
 * backgrounds the app; some devices/ROMs deliver the intent to `MainActivity`
 * only). The actual exchange happens here via the single-flight
 * `exchangeHandoff()`, which is safe if `openAuthSessionAsync` also completes:
 * the same code is never exchanged twice, so racing the two paths cannot wipe
 * the new session or loop back to login.
 */
export default function AuthCallbackRoute() {
  const params = useLocalSearchParams<{ handoff?: string; auth?: string }>();
  const queryClient = useQueryClient();
  const router = useRouter();
  const [failed, setFailed] = useState(false);
  const started = useRef(false);

  // Reconstruct the raw callback URL so parseAuthCallbackUrl validates it.
  const synthetic =
    typeof params.handoff === 'string' || params.auth === 'error'
      ? `goquiz://auth/callback?${new URLSearchParams(
          params.handoff ? { handoff: params.handoff } : params.auth ? { auth: params.auth } : {},
        ).toString()}`
      : null;

  const parsed = synthetic ? parseAuthCallbackUrl(synthetic) : null;

  useEffect(() => {
    if (started.current || !parsed?.handoff) return;
    started.current = true;
    void exchangeHandoff(parsed.handoff).then((result) => {
      if (result.status === 'signed-in') {
        clearUserScopedQueries(queryClient, { preserveCurrentProfile: true });
        queryClient.setQueryData([...AUTH_QUERY_KEY, 'me'], result.profile);
        router.replace('/');
      } else {
        setFailed(true);
      }
    });
  }, [parsed?.handoff, queryClient, router]);

  if (parsed?.error) {
    return <Redirect href="/sign-in" />;
  }

  if (!parsed?.handoff) {
    // No handoff on this launch (e.g. user returned mid-flow): the ClassGate /
    // home route decides guest vs signed-in from the cached profile. Redirect
    // to root - the app no longer discards a pending sign-in's result.
    return <Redirect href="/" />;
  }

  return (
    <View className="flex-1 items-center justify-center bg-background px-6">
      <AppText variant="heading" className="text-center">
        {failed ? 'Sign-in could not be completed' : 'Completing sign-in…'}
      </AppText>
      {failed ? (
        <AppText variant="caption" className="mt-2 text-center">
          Please go back and try signing in again.
        </AppText>
      ) : null}
    </View>
  );
}
