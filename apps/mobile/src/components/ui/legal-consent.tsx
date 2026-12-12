import { Ionicons } from '@expo/vector-icons';
import { useTheme } from 'app-frontend';
import { useRouter } from 'expo-router';
import { Pressable, Text, View } from 'react-native';
import { acceptLegal, hasAcceptedLegal } from '@/lib/legal';
import { palette } from '@/theme/tokens';
import { AppText } from './text';

/** Sentence shown under the entry CTA, with tappable Terms/Privacy links. */
export function LegalConsentText() {
  const router = useRouter();
  const { resolved } = useTheme();
  const colors = palette[resolved === 'dark' ? 'dark' : 'light'];
  const linkStyle = { color: colors.primary };
  return (
    <Text className="text-center text-xs leading-5 text-muted-foreground">
      By continuing to use this service, you agree to our{' '}
      <Text
        accessibilityRole="link"
        accessibilityLabel="Read the Terms and Conditions"
        style={linkStyle}
        className="font-semibold underline"
        onPress={() => router.push('/terms')}
      >
        Terms and Conditions
      </Text>{' '}
      and{' '}
      <Text
        accessibilityRole="link"
        accessibilityLabel="Read the Privacy Policy"
        style={linkStyle}
        className="font-semibold underline"
        onPress={() => router.push('/privacy')}
      >
        Privacy Policy
      </Text>
      .
    </Text>
  );
}

/**
 * Required checkbox: ticking the box (or having accepted on a previous
 * launch) enables guest continue and Google sign-in. Tapping a legal link
 * opens the document and must not toggle the box.
 */
export function LegalConsentCheckbox(props: {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  error?: string;
}) {
  const { resolved } = useTheme();
  const colors = palette[resolved === 'dark' ? 'dark' : 'light'];
  const router = useRouter();
  const { checked, onCheckedChange, error } = props;
  const linkStyle = { color: colors.primary };

  const setChecked = (next: boolean) => {
    if (next) acceptLegal();
    onCheckedChange(next);
  };

  const openTerms = () => router.push('/terms');
  const openPrivacy = () => router.push('/privacy');

  return (
    <View>
      <Pressable
        accessibilityRole="checkbox"
        accessibilityState={{ checked }}
        accessibilityLabel="I agree to the Terms and Conditions and Privacy Policy"
        hitSlop={6}
        onPress={() => setChecked(!checked)}
        className="flex-row items-start gap-3 rounded-xl border border-border bg-surface px-3 py-3 active:opacity-80"
      >
        <View
          className={`mt-0.5 h-6 w-6 items-center justify-center rounded-md border ${
            checked ? 'border-primary bg-primary' : 'border-border bg-surface'
          }`}
        >
          {checked ? (
            <Ionicons name="checkmark" size={16} color={colors.primaryForeground} />
          ) : null}
        </View>
        <Text className="flex-1 text-xs leading-5 text-muted-foreground">
          I agree to the{' '}
          <Text
            accessibilityRole="link"
            accessibilityLabel="Read the Terms and Conditions"
            style={linkStyle}
            className="font-semibold underline"
            onPress={(event) => {
              event.stopPropagation();
              openTerms();
            }}
          >
            Terms and Conditions
          </Text>{' '}
          and{' '}
          <Text
            accessibilityRole="link"
            accessibilityLabel="Read the Privacy Policy"
            style={linkStyle}
            className="font-semibold underline"
            onPress={(event) => {
              event.stopPropagation();
              openPrivacy();
            }}
          >
            Privacy Policy
          </Text>
          .
        </Text>
      </Pressable>
      {error ? (
        <AppText className="mt-2 text-center text-xs font-medium text-destructive">{error}</AppText>
      ) : null}
    </View>
  );
}

/** Initial checked state: true only when acceptance was stored earlier. */
export { hasAcceptedLegal };
