import { APP_NAME } from '@invoxa/shared';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { useSession } from '../src/auth/SessionProvider';
import { exchangeGoogleCode } from '../src/api/endpoints';
import { Button } from '../src/components/Button';
import { Screen } from '../src/components/Screen';
import { errorMessage } from '../src/lib/errors';
import { spacing, typeScale } from '../src/theme/tokens';
import { useTheme } from '../src/theme/ThemeProvider';

/**
 * Where the browser lands after Google: the API has already created or found the
 * account and appended a one-time exchange code. This screen redeems it for a session and
 * goes straight into the app.
 */
export default function AuthCallbackScreen() {
  const { colors } = useTheme();
  const router = useRouter();
  const { signInWithToken } = useSession();
  const params = useLocalSearchParams<{ code?: string; error?: string }>();

  const code = Array.isArray(params.code) ? params.code[0] : params.code;
  const failed = Boolean(Array.isArray(params.error) ? params.error[0] : params.error);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    if (!code) {
      setMessage(
        failed
          ? 'Google could not finish signing you in. Try again.'
          : 'That sign-in link is missing its token. Try again.',
      );
      return;
    }

    void (async () => {
      try {
        const exchanged = await exchangeGoogleCode(code);
        await signInWithToken(exchanged.token);
        if (active) router.replace('/');
      } catch (error) {
        if (active) setMessage(errorMessage(error));
      }
    })();

    return () => {
      active = false;
    };
  }, [code, failed, signInWithToken, router]);

  return (
    <Screen edges={['top', 'bottom', 'left', 'right']}>
      <View style={styles.container}>
        <View style={styles.body}>
          <Text style={[styles.name, { color: colors.text }]}>{APP_NAME}</Text>
          {message ? (
            <Text style={[styles.message, { color: colors.textMuted }]}>{message}</Text>
          ) : (
            <>
              <ActivityIndicator color={colors.text} />
              <Text style={[styles.message, { color: colors.textMuted }]}>Signing you in…</Text>
            </>
          )}
        </View>

        {message ? (
          <Button title="Back to sign in" onPress={() => router.replace('/welcome')} />
        ) : null}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    padding: spacing.xl,
    justifyContent: 'space-between',
  },
  body: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.md,
  },
  name: {
    ...typeScale.title,
  },
  message: {
    ...typeScale.body,
    textAlign: 'center',
    maxWidth: 320,
  },
});
