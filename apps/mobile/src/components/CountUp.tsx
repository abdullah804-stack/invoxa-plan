import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Animated, Easing } from 'react-native';
import { motion } from '../theme/tokens';
import { useTheme } from '../theme/ThemeProvider';

/**
 * Counts a number up from zero the first time it appears. Renders through a
 * function so money keeps its currency formatting on every frame, and jumps
 * straight to the final value when the phone asks for reduced motion.
 */
export function CountUp({
  value,
  children,
  duration = motion.countUp,
}: {
  value: number;
  children: (display: number) => ReactNode;
  duration?: number;
}) {
  const { reduceMotion } = useTheme();
  const animated = useRef(new Animated.Value(value)).current;
  const [display, setDisplay] = useState(value);
  const seen = useRef<number | null>(null);

  useEffect(() => {
    if (seen.current === null) {
      seen.current = value;
      if (reduceMotion) {
        animated.setValue(value);
        setDisplay(value);
        return undefined;
      }
      animated.setValue(0);
      const listener = animated.addListener(({ value: next }) => setDisplay(next));
      const animation = Animated.timing(animated, {
        toValue: value,
        duration,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: false,
      });
      animation.start();
      return () => {
        animation.stop();
        animated.removeListener(listener);
      };
    }

    if (seen.current !== value) {
      seen.current = value;
      const listener = animated.addListener(({ value: next }) => setDisplay(next));
      const animation = Animated.timing(animated, {
        toValue: value,
        duration: reduceMotion ? 0 : motion.standard,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: false,
      });
      animation.start();
      return () => {
        animation.stop();
        animated.removeListener(listener);
      };
    }
    return undefined;
  }, [animated, duration, reduceMotion, value]);

  const shown = useMemo(() => (reduceMotion ? value : display), [display, reduceMotion, value]);
  return <>{children(shown)}</>;
}
