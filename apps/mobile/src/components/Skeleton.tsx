import { useEffect, useRef } from 'react';
import { Animated, Easing, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { motion, radius } from '../theme/tokens';
import { useTheme } from '../theme/ThemeProvider';

interface SkeletonProps {
  width?: number | `${number}%`;
  height?: number;
  /** Match the real element: cards are 20, pills are 999. */
  round?: number;
  style?: StyleProp<ViewStyle>;
}

/**
 * A shimmering block that holds the shape of the real content, so a screen
 * never shows a blank page or a lone spinner while it loads.
 */
export function Skeleton({ width = '100%', height = 16, round = radius.sm, style }: SkeletonProps) {
  const { colors, reduceMotion } = useTheme();
  const sweep = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (reduceMotion) return;
    const loop = Animated.loop(
      Animated.timing(sweep, {
        toValue: 1,
        duration: motion.skeleton,
        easing: Easing.linear,
        useNativeDriver: true,
      }),
    );
    loop.start();
    return () => loop.stop();
  }, [reduceMotion, sweep]);

  return (
    <View
      style={[
        styles.block,
        { width, height, borderRadius: round, backgroundColor: colors.skeleton },
        style,
      ]}
    >
      {reduceMotion ? null : (
        <Animated.View
          style={[
            styles.sweep,
            {
              backgroundColor: colors.sheen,
              transform: [
                {
                  translateX: sweep.interpolate({
                    inputRange: [0, 1],
                    outputRange: [-260, 260],
                  }),
                },
              ],
            },
          ]}
        />
      )}
    </View>
  );
}

/** A list's loading state: three rows the height of a real one. */
export function SkeletonRows({ rows = 3 }: { rows?: number }) {
  return (
    <View style={styles.rows}>
      {Array.from({ length: rows }, (_, index) => (
        <Skeleton key={index} height={64} round={radius.card} />
      ))}
    </View>
  );
}

/**
 * The Home loading state, shaped exactly like the page it replaces: the money
 * carousel, the next-action card, the quick chips, the feature deck and the
 * invoice row all keep their height, so nothing moves when the data lands.
 */
export function SkeletonHome() {
  return (
    <View style={styles.home}>
      <Skeleton height={196} round={radius.card} />
      <Skeleton height={18} width="22%" round={radius.pill} style={styles.homeDots} />
      <Skeleton height={96} round={radius.card} />
      <View style={styles.homeRow}>
        {Array.from({ length: 4 }, (_, index) => (
          <Skeleton key={index} width={52} height={52} round={radius.pill} />
        ))}
      </View>
      <Skeleton height={206} round={radius.card} />
      <View style={styles.homeHeader}>
        <Skeleton width="45%" height={32} round={radius.pill} />
        <Skeleton width={60} height={16} />
      </View>
      <Skeleton height={96} round={radius.card} />
    </View>
  );
}

const styles = StyleSheet.create({
  block: {
    overflow: 'hidden',
  },
  sweep: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
  rows: {
    gap: 12,
  },
  home: {
    gap: 16,
  },
  homeHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  homeRow: {
    flexDirection: 'row',
    gap: 12,
  },
  homeDots: {
    alignSelf: 'center',
  },
});
