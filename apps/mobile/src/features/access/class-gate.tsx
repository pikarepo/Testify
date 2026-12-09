import { Ionicons } from '@expo/vector-icons';
import { useJoinEnrollmentCode, useVerifyEnrollmentCode } from 'app-frontend';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/input';
import { AppText } from '@/components/ui/text';
import { useStudentAccess } from '@/hooks/use-student-access';
import { useThemeColors } from '@/hooks/use-theme-colors';
import { guestClassFromAccess, saveGuestClass } from '@/lib/guest-class';

/**
 * Class access gate for both modes.
 *
 * Guests verify an administrator-issued enrollment code and keep the class on
 * this device. Signed-in students without a class bind the same code to their
 * account. The gate never asks for an account.
 */
export function ClassGate({ children }: { children: React.ReactNode }) {
  const access = useStudentAccess();
  const colors = useThemeColors();
  const insets = useSafeAreaInsets();
  const verify = useVerifyEnrollmentCode();
  const join = useJoinEnrollmentCode();

  const [code, setCode] = useState('');
  const [error, setError] = useState('');

  const visible = !access.loading && access.needsClass;
  const guest = access.isGuest;
  const pending = guest ? verify.isPending : join.isPending;

  if (!visible) return children;

  const submit = () => {
    const entered = code.trim();
    if (!entered || pending) return;
    setError('');
    const action = guest ? verify : join;
    action.mutate(entered, {
      onSuccess: (verified) => {
        if (guest) saveGuestClass(guestClassFromAccess(verified, entered));
        setCode('');
      },
      onError: (cause) => {
        setError(
          cause instanceof Error ? cause.message : 'That enrollment code could not be verified.',
        );
      },
    });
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
            {guest ? 'Choose your class' : 'Join your class'}
          </AppText>
          <AppText variant="caption" className="mt-2 text-center leading-5">
            {guest
              ? 'Enter the class code from your instructor. No account needed — you can keep studying as a guest on this device.'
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
            label={pending ? 'Checking…' : guest ? 'Continue to my class' : 'Join this class'}
            size="lg"
            fullWidth
            loading={pending}
            disabled={code.trim().length < 4}
            onPress={submit}
          />
          <AppText variant="caption" className="text-center">
            Your instructor can give you this code.
          </AppText>
        </View>
      </View>
    </KeyboardAvoidingView>
  );
}
