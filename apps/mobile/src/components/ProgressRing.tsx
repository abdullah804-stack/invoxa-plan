import { useEffect, useRef, type ReactNode } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import { motion } from '../theme/tokens';
import { useTheme } from '../theme/ThemeProvider';

/**
 * A segmented ring: 36 short arcs drawn around a circle, filled up to the
 * value. Built from views rather than SVG so it needs no extra native module,
 * and it draws in over the emphasis duration. Pass the number it represents as
 * `children`; the ring itself is decorative and the label is read out instead.
 */
export function ProgressRing({
  progress,
  size = 112,
  stroke = 4,
  segments = 36,
  label,
  children,
}: {
  /** 0 to 1. */
  progress: number;
  size?: number;
  stroke?: number;
  segments?: number;
  /** Read out to screen readers, e.g. "68% of this month collected". */
  label?: string;
  children?: ReactNode;
}) {
  const { colors, reduceMotion } = useTheme();
  const draw = useRef(new Animated.Value(reduceMotion ? 1 : 0)).current;
  const clamped = Math.max(0, Math.min(1, Number.isFinite(progress) ? progress : 0));
  const filled = Math.round(clamped * segments);
  const radius = size / 2 - stroke / 2;
  const segmentWidth = Math.max(2, ((2 * Math.PI * radius) / segments) * 0.62);

  useEffect(() => {
    if (reduceMotion) {
      draw.setValue(1);
      return;
    }
    const animation = Animated.timing(draw, {
      toValue: 1,
      duration: motion.drawIn,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    });
    animation.start();
    return () => animation.stop();
  }, [draw, reduceMotion]);

  return (
    <View
      style={{ width: size, height: size }}
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      accessibilityValue={{ min: 0, max: 100, now: Math.round(clamped * 100) }}
    >
      <Animated.View
        style={{
          width: size,
          height: size,
          opacity: draw,
          transform: [{ scale: draw.interpolate({ inputRange: [0, 1], outputRange: [0.92, 1] }) }],
        }}
      >
        {Array.from({ length: segments }, (_, index) => {
          const angle = (360 / segments) * index;
          const on = index < filled;
          return (
            <View
              key={index}
              style={[
                styles.segment,
                {
                  width: segmentWidth,
                  height: stroke,
                  borderRadius: stroke,
                  left: size / 2 - segmentWidth / 2,
                  top: size / 2 - stroke / 2,
                  backgroundColor: on ? colors.neon : colors.border,
                  transform: [{ rotate: `${angle}deg` }, { translateY: -radius }],
                },
              ]}
            />
          );
        })}
      </Animated.View>
      <View style={styles.center}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  segment: {
    position: 'absolute',
  },
  center: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 1,
  },
});
