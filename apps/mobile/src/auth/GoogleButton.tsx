import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Button } from '../components/Button';
import { errorMessage } from '../lib/errors';
import { spacing, typeScale } from '../theme/tokens';
import { useTheme } from '../theme/ThemeProvider';
import { startGoogleSignIn } from './google';

/**
 * One button for both cases: Google proves the email, and the server either signs
 * the existing account in or creates the account and its first business. The app
 * comes back on /auth already signed in.
 */
export function GoogleButton({ title = 'Continue with Google' }: { title?: string }) {
  const { colors } = useTheme();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const press = async () => {
    setError(null);
    setBusy(true);
    try {
      await startGoogleSignIn();
    } catch (problem) {
      setError(errorMessage(problem));
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.wrapper}>
      <Button title={title} icon="logo-google" onPress={() => void press()} loading={busy} />
      {error ? <Text style={[styles.error, { color: colors.danger }]}>{error}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    gap: spacing.xs,
  },
  error: {
    ...typeScale.small,
    textAlign: 'center',
  },
});
