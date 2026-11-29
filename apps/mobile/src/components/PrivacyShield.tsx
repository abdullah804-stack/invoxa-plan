import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import { AppState, Platform, StyleSheet, Text, View } from 'react-native';
import { spacing, typeScale } from '../theme/tokens';
import { useTheme } from '../theme/ThemeProvider';

/**
 * The app switcher keeps a picture of the last screen, which would show an
 * invoice to anyone holding the phone. While the app is not in front this cover
 * hides it, so the switch-app view shows a lock instead of the books.
 *
 * It covers the app on both platforms; it is not a screenshot blocker, which
 * would need a native capture setting.
 */
export function PrivacyShield() {
  const { colors } = useTheme();
  const [hidden, setHidden] = useState(false);

  useEffect(() => {
    if (Platform.OS === 'web') return;
    const subscription = AppState.addEventListener('change', (state) =>
      setHidden(state !== 'active'),
    );
    return () => subscription.remove();
  }, []);

  if (!hidden) return null;

  return (
    <View
      style={[StyleSheet.absoluteFill, styles.cover, { backgroundColor: colors.background }]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <View style={[styles.mark, { backgroundColor: colors.accentSoft }]}>
        <Ionicons name="lock-closed-outline" size={26} color={colors.accent} />
      </View>
      <Text style={[styles.label, { color: colors.textMuted }]}>Invoxa is hidden</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  cover: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
  },
  mark: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: {
    ...typeScale.small,
  },
});
