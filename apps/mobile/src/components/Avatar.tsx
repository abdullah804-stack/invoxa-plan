import { Image, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { initialsOf } from '../lib/labels';
import { fonts, hexToRgba, mixWith, radius } from '../theme/tokens';
import { useTheme } from '../theme/ThemeProvider';

/**
 * Client and business identities. A logo when there is one, otherwise initials
 * in a colour that never changes for that name: the same client is the same
 * colour on every screen, which is what makes a list scannable.
 */
const HUES = ['#27E8C8', '#3B8BFF', '#B6F23A', '#9B7BFF', '#F0A868', '#F07A90'];

function hueFor(name: string): string {
  let hash = 0;
  for (let index = 0; index < name.length; index += 1) {
    hash = (hash * 31 + name.charCodeAt(index)) % 100000;
  }
  return HUES[hash % HUES.length] as string;
}

export function Avatar({
  name,
  size = 44,
  uri,
  tone = 'soft',
  style,
}: {
  name: string;
  size?: number;
  /** A business logo, shown instead of the initials. */
  uri?: string | null;
  /** `solid` is the strong block used in a header, `soft` the quiet list tone. */
  tone?: 'soft' | 'solid';
  style?: StyleProp<ViewStyle>;
}) {
  const { colors, theme } = useTheme();
  const hue = hueFor(name || 'Invoxa');
  const solid = tone === 'solid';

  const background = solid ? colors.inverse : hexToRgba(hue, theme === 'dark' ? 0.18 : 0.14);
  const foreground = solid
    ? colors.onInverse
    : theme === 'dark'
      ? mixWith(hue, '#FFFFFF', 0.18)
      : mixWith(hue, '#000000', 0.42);

  return (
    <View
      style={[
        styles.base,
        {
          width: size,
          height: size,
          borderRadius: solid ? size / 2 : radius.input,
          backgroundColor: background,
          borderColor: solid ? 'transparent' : hexToRgba(hue, theme === 'dark' ? 0.32 : 0.22),
        },
        style,
      ]}
    >
      {uri ? (
        <Image
          source={{ uri }}
          resizeMode="contain"
          style={{ width: size * 0.66, height: size * 0.66 }}
          accessibilityIgnoresInvertColors
        />
      ) : (
        <Text style={[styles.letters, { fontSize: Math.round(size * 0.36), color: foreground }]}>
          {initialsOf(name || 'Invoxa')}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  base: {
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    overflow: 'hidden',
  },
  letters: {
    fontFamily: fonts.headingSemibold,
    letterSpacing: 0.4,
  },
});
