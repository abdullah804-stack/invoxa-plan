import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { initialsOf } from '../lib/labels';
import { fonts, radius } from '../theme/tokens';
import { useTheme } from '../theme/ThemeProvider';

/**
 * Initials in a rounded square: the business on the dashboard, the person on
 * settings, the client on a row. `inverse` is the solid block, `soft` the quiet
 * one used inside lists.
 */
export function Monogram({
  name,
  size = 44,
  tone = 'inverse',
  style,
}: {
  name: string;
  size?: number;
  tone?: 'inverse' | 'soft';
  style?: StyleProp<ViewStyle>;
}) {
  const { colors } = useTheme();
  const inverse = tone === 'inverse';

  return (
    <View
      style={[
        styles.base,
        {
          width: size,
          height: size,
          borderRadius: radius.md,
          backgroundColor: inverse ? colors.inverse : colors.surfaceMuted,
          borderColor: inverse ? 'transparent' : colors.border,
        },
        style,
      ]}
    >
      <Text
        style={[
          styles.letters,
          {
            fontSize: Math.round(size * 0.36),
            color: inverse ? colors.onInverse : colors.text,
          },
        ]}
      >
        {initialsOf(name)}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  base: {
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
  },
  letters: {
    fontFamily: fonts.headingSemibold,
    letterSpacing: 0.4,
  },
});
