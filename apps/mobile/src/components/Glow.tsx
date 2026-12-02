import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { useTheme } from '../theme/ThemeProvider';

/**
 * A soft radial accent glow behind a header. Built from many concentric discs
 * of the same low alpha, so the falloff reads as a gradient rather than rings:
 * light adds up toward the centre and disappears at the edge. Static, so it
 * costs nothing once laid out, and it never intercepts a touch.
 */
const DISCS = 32;

export function Glow({ size = 340, style }: { size?: number; style?: StyleProp<ViewStyle> }) {
  const { colors, theme } = useTheme();
  const strength = theme === 'dark' ? 1 : 0.72;
  // Low enough per disc that 24 of them stack into an even wash.
  const alpha = 0.042 * strength;

  return (
    <View
      pointerEvents="none"
      style={[styles.host, { width: size, height: size, top: -size / 2 }, style]}
    >
      {Array.from({ length: DISCS }, (_, index) => {
        const scale = 1 - (index / DISCS) * 0.88;
        return (
          <View
            key={index}
            style={[
              styles.disc,
              {
                width: size * scale,
                height: size * scale,
                borderRadius: (size * scale) / 2,
                backgroundColor: colors.neon,
                opacity: alpha,
              },
            ]}
          />
        );
      })}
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
