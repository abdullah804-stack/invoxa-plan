import { useEffect, useMemo } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import { motion } from '../theme/tokens';
import { useTheme } from '../theme/ThemeProvider';

/**
 * A week-by-week bar sparkline. Bars grow from the baseline over the draw-in
 * duration; only height is animated, and reduced motion shows the final row.
 */
export function Sparkline({
  values,
  height = 44,
  gap = 6,
  label,
}: {
  values: number[];
  height?: number;
  gap?: number;
  label?: string;
}) {
  const { colors, reduceMotion } = useTheme();
  const bars = useMemo(
    () => values.map(() => new Animated.Value(reduceMotion ? 1 : 0)),
    [reduceMotion, values],
  );
  const max = Math.max(...values, 1);

  useEffect(() => {
    if (reduceMotion) {
      for (const bar of bars) bar.setValue(1);
      return;
    }
    const animations = bars.map((bar, index) =>
      Animated.timing(bar, {
        toValue: 1,
        duration: motion.drawIn,
        delay: index * motion.stagger,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: false,
      }),
    );
    for (const animation of animations) animation.start();
    return () => {
      for (const animation of animations) animation.stop();
    };
  }, [bars, reduceMotion]);

  return (
    <View
      accessible={Boolean(label)}
      accessibilityLabel={label}
      style={[styles.row, { height, gap }]}
    >
      {values.map((value, index) => {
        const target = Math.max(3, Math.round((value / max) * height));
        const bar = bars[index] as Animated.Value;
        return (
          <Animated.View
            key={index}
            style={[
              styles.bar,
              {
                height: bar.interpolate({ inputRange: [0, 1], outputRange: [2, target] }),
                opacity: bar.interpolate({ inputRange: [0, 1], outputRange: [0.3, 1] }),
                backgroundColor: index === values.length - 1 ? colors.neon : colors.neonSoft,
                borderColor: index === values.length - 1 ? colors.neon : colors.border,
              },
            ]}
          />
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'flex-end',
  },
  bar: {
    flex: 1,
    borderRadius: 4,
    borderWidth: StyleSheet.hairlineWidth,
    minWidth: 4,
  },
});
