import { loginSchema } from '@invoxa/shared';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { GoogleButton } from '../src/auth/GoogleButton';
import { useSession } from '../src/auth/SessionProvider';
import { AuthShell } from '../src/components/AuthShell';
import { Button } from '../src/components/Button';
import { TextField } from '../src/components/TextField';
import { errorMessage, fieldErrors } from '../src/lib/errors';
import { zodFieldErrors } from '../src/lib/validation';
import { spacing, typeScale } from '../src/theme/tokens';
import { useTheme } from '../src/theme/ThemeProvider';

export default function LoginScreen() {
  const { colors } = useTheme();
  const router = useRouter();
  const { signIn } = useSession();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    const parsed = loginSchema.safeParse({ email, password });
    if (!parsed.success) {
      setErrors(zodFieldErrors(parsed.error));
      return;
    }

    setErrors({});
    setSubmitError(null);
    setBusy(true);
    try {
      await signIn({ email: parsed.data.email, password: parsed.data.password });
      router.replace('/');
    } catch (error) {
      setErrors(fieldErrors(error));
      setSubmitError(errorMessage(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthShell blurb="Sign in to see what you are owed." onBack={() => router.back()}>
      <GoogleButton />

      <View style={styles.orRow}>
        <View style={[styles.rule, { backgroundColor: colors.border }]} />
        <Text style={[styles.or, { color: colors.textMuted }]}>or use your email</Text>
        <View style={[styles.rule, { backgroundColor: colors.border }]} />
      </View>

      <View style={styles.form}>
        <TextField
          label="Email"
          value={email}
          onChangeText={setEmail}
          placeholder="you@business.com"
          error={errors['email']}
          keyboardType="email-address"
          autoCapitalize="none"
          autoComplete="email"
          textContentType="emailAddress"
          autoCorrect={false}
        />
        <TextField
          label="Password"
          value={password}
          onChangeText={setPassword}
          placeholder="Your password"
          error={errors['password']}
          secureTextEntry
          autoCapitalize="none"
          autoComplete="current-password"
          textContentType="password"
          onSubmitEditing={() => void submit()}
          returnKeyType="go"
        />

        {submitError ? (
          <Text style={[styles.error, { color: colors.danger }]}>{submitError}</Text>
        ) : null}

        <Button title="Sign in" onPress={() => void submit()} loading={busy} />
      </View>

      <Pressable
        accessibilityRole="button"
        onPress={() => router.replace('/register')}
        style={styles.switchRow}
      >
        <Text style={[styles.switchText, { color: colors.textMuted }]}>
          New to Invoxa?{' '}
          <Text style={{ color: colors.text, fontFamily: typeScale.bodyStrong.fontFamily }}>
            Create an account
          </Text>
        </Text>
      </Pressable>
    </AuthShell>
  );
}

const styles = StyleSheet.create({
  orRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.xs,
  },
  rule: {
    flex: 1,
    height: StyleSheet.hairlineWidth,
  },
  or: {
    ...typeScale.small,
  },
  form: {
    gap: spacing.md,
  },
  error: {
    ...typeScale.small,
  },
  switchRow: {
    paddingVertical: spacing.sm,
    alignItems: 'center',
  },
  switchText: {
    ...typeScale.small,
  },
});
