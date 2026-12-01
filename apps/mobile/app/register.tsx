import { registerSchema } from '@invoxa/shared';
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

export default function RegisterScreen() {
  const { colors } = useTheme();
  const router = useRouter();
  const { register } = useSession();

  const [name, setName] = useState('');
  const [businessName, setBusinessName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    const parsed = registerSchema.safeParse({
      name,
      email,
      password,
      ...(businessName.trim() ? { businessName } : {}),
    });
    if (!parsed.success) {
      setErrors(zodFieldErrors(parsed.error));
      return;
    }

    setErrors({});
    setSubmitError(null);
    setBusy(true);
    try {
      await register(parsed.data);
      // Straight to the app: business details and branding are optional and live
      // in Settings, so nobody has to fill a form before their first invoice.
      router.replace('/');
    } catch (error) {
      setErrors(fieldErrors(error));
      setSubmitError(errorMessage(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthShell
      blurb="One account, one business. Your logo and colour can come later."
      onBack={() => router.back()}
    >
      <GoogleButton title="Sign up with Google" />

      <View style={styles.orRow}>
        <View style={[styles.rule, { backgroundColor: colors.border }]} />
        <Text style={[styles.or, { color: colors.textMuted }]}>or use your email</Text>
        <View style={[styles.rule, { backgroundColor: colors.border }]} />
      </View>

      <View style={styles.form}>
        <TextField
          label="Your name"
          value={name}
          onChangeText={setName}
          placeholder="Amina Yusuf"
          error={errors['name']}
          autoComplete="name"
          textContentType="name"
        />
        <TextField
          label="Business name"
          value={businessName}
          onChangeText={setBusinessName}
          placeholder="Amina Design Studio"
          error={errors['businessName']}
          hint="Leave blank to use your own name"
          autoCapitalize="words"
        />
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
          placeholder="At least 8 characters"
          error={errors['password']}
          hint="8 characters or more"
          secureTextEntry
          autoCapitalize="none"
          autoComplete="new-password"
          textContentType="newPassword"
        />

        {submitError ? (
          <Text style={[styles.error, { color: colors.danger }]}>{submitError}</Text>
        ) : null}

        <Button title="Create account" onPress={() => void submit()} loading={busy} />
      </View>

      <Pressable
        accessibilityRole="button"
        onPress={() => router.replace('/login')}
        style={styles.switchRow}
      >
        <Text style={[styles.switchText, { color: colors.textMuted }]}>
          Already have an account?{' '}
          <Text style={{ color: colors.text, fontFamily: typeScale.bodyStrong.fontFamily }}>
            Sign in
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
