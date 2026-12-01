import { useRouter } from 'expo-router';
import { StyleSheet, Text } from 'react-native';
import { AuthShell } from '../src/components/AuthShell';
import { Button } from '../src/components/Button';
import { GoogleButton } from '../src/auth/GoogleButton';
import { spacing, typeScale } from '../src/theme/tokens';
import { useTheme } from '../src/theme/ThemeProvider';

export default function WelcomeScreen() {
  const { colors } = useTheme();
  const router = useRouter();

  return (
    <AuthShell blurb="Invoice from your phone in under a minute. See who has paid and what is still owed.">
      <GoogleButton />
      <Button
        title="Sign in with email"
        variant="secondary"
        onPress={() => router.push('/login')}
      />
      <Text style={[styles.footnote, { color: colors.textMuted }]}>
        New here? Continuing with Google creates your account. Free to start, no card details.
      </Text>
    </AuthShell>
  );
}

const styles = StyleSheet.create({
  footnote: {
    ...typeScale.small,
    textAlign: 'center',
    paddingHorizontal: spacing.sm,
    marginTop: spacing.xs,
  },
});
