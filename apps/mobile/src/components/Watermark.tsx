import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { useTheme } from '../theme/ThemeProvider';

/**
 * The Invoxa X mark at a few percent opacity: the one signature element, used
 * as a watermark on hero cards. Drawn from two bars so it needs no asset and
 * inherits whatever the hero's foreground colour is.
 */
export function Watermark({
  size = 180,
  color,
  style,
}: {
  size?: number;
  color?: string;
  style?: StyleProp<ViewStyle>;
}) {
  const { colors } = useTheme();
  const bar = Math.max(1, Math.round(size * 0.055));

  return (
    <View pointerEvents="none" style={[styles.host, { width: size, height: size }, style]}>
      <View
        style={[
          styles.bar,
          {
            width: bar,
            height: size,
            backgroundColor: color ?? colors.onInverse,
            transform: [{ rotate: '45deg' }],
          },
        ]}
      />
      <View
        style={[
          styles.bar,
          {
            width: bar,
            height: size,
            backgroundColor: color ?? colors.onInverse,
            transform: [{ rotate: '-45deg' }],
          },
        ]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  host: {
    alignItems: 'center',
    justifyContent: 'center',
    opacity: 0.06,
  },
  bar: {
    position: 'absolute',
    borderRadius: 2,
  },
});
