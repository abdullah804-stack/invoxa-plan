import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import type { ReactNode } from 'react';
import { radius, spacing } from '../theme/tokens';
import { useTheme } from '../theme/ThemeProvider';
import { Watermark } from './Watermark';

/**
 * The app's one card. A hairline edge, a very faint top highlight in dark mode
 * and a 20pt radius. `hero` flips it to the inverse surface and adds the X mark
 * watermark: the money card on Home is the only hero card per screen.
 */
export function Card({
  children,
  style,
  hero = false,
  watermark = hero,
  padded = true,
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  hero?: boolean;
  watermark?: boolean;
  padded?: boolean;
}) {
  const { colors } = useTheme();

  return (
    <View
      style={[
        styles.card,
        padded ? styles.padded : null,
        {
          backgroundColor: hero ? colors.inverse : colors.surface,
          borderColor: hero ? colors.inverseBorder : colors.border,
        },
        style,
      ]}
    >
      {colors.sheen !== 'transparent' && !hero ? (
        <View pointerEvents="none" style={[styles.sheen, { backgroundColor: colors.sheen }]} />
      ) : null}
      {watermark ? (
        <View pointerEvents="none" style={styles.watermark}>
          <Watermark size={200} color={hero ? colors.onInverse : colors.text} />
        </View>
      ) : null}
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: radius.card,
    borderWidth: 1,
    overflow: 'hidden',
  },
  padded: {
    padding: spacing.lg,
  },
  sheen: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 1,
  },
  watermark: {
    position: 'absolute',
    right: -46,
    top: -34,
  },
});
