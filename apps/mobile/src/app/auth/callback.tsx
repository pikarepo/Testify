import { useQueryClient } from '@tanstack/react-query';
import { AUTH_QUERY_KEY, clearUserScopedQueries } from 'app-frontend';
import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { AppText } from '@/components/ui/text';
import { exchangeHandoff } from '@/features/auth/native-sign-in';

/**
 * OAuth deep-link target (`goquiz://auth/callback` or Expo Go's `/--/auth/callback`).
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
  const params = useLocalSearchParams<{ handoff?: string | string[]; auth?: string | string[] }>();
  const queryClient = useQueryClient();
  const router = useRouter();
  const [failed, setFailed] = useState(false);
  const started = useRef(false);

  const rawHandoff = Array.isArray(params.handoff) ? params.handoff[0] : params.handoff;
  const handoff =
    typeof rawHandoff === 'string' && rawHandoff.trim() ? rawHandoff.trim() : undefined;
  const rawAuth = Array.isArray(params.auth) ? params.auth[0] : params.auth;
  const hasError = rawAuth === 'error';

  useEffect(() => {
    if (started.current || !handoff) return;
    started.current = true;
    let active = true;
    void exchangeHandoff(handoff).then((result) => {
      if (!active) return;
      if (result.status === 'signed-in') {
        clearUserScopedQueries(queryClient, { preserveCurrentProfile: true });
        queryClient.setQueryData([...AUTH_QUERY_KEY, 'me'], result.profile);
        router.replace('/');
      } else {
        setFailed(true);
      }
    });
    return () => {
      active = false;
    };
  }, [handoff, queryClient, router]);

  if (hasError) {
    return <Redirect href="/sign-in" />;
  }

  if (!handoff) {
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
