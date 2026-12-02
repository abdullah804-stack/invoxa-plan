import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { useTheme } from '../theme/ThemeProvider';

/**
 * A soft radial accent glow behind a header, made from a few concentric
 * translucent discs. It is the accent's one atmospheric moment: dark stays
 * near-black, the light theme barely tints the top of the page.
 */
export function Glow({ size = 340, style }: { size?: number; style?: StyleProp<ViewStyle> }) {
  const { colors, theme } = useTheme();
  const strength = theme === 'dark' ? 1 : 0.7;

  return (
    <View
      pointerEvents="none"
      style={[styles.host, { width: size, height: size, top: -size / 2 }, style]}
    >
      {[
        { scale: 1, opacity: 0.1 },
        { scale: 0.74, opacity: 0.14 },
        { scale: 0.48, opacity: 0.2 },
        { scale: 0.26, opacity: 0.26 },
      ].map((disc) => (
        <View
          key={disc.scale}
          style={[
            styles.disc,
            {
              width: size * disc.scale,
              height: size * disc.scale,
              borderRadius: (size * disc.scale) / 2,
              backgroundColor: colors.neon,
              opacity: disc.opacity * strength,
            },
          ]}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  host: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
  },
  disc: {
    position: 'absolute',
  },
});
