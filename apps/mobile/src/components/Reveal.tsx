import { usePathname } from 'expo-router';
import { createContext, useContext, useEffect, useRef, type ReactNode } from 'react';
import { Animated, Easing, type StyleProp, type ViewStyle } from 'react-native';
import { motion } from '../theme/tokens';
import { useTheme } from '../theme/ThemeProvider';

/**
 * Screens seen in this session. A screen that has been seen once renders its
 * content straight away next time; only a first visit gets the entrance.
 */
const seenScreens = new Set<string>();

const EntranceContext = createContext(true);

/**
 * Decides once per screen instance whether its content should animate in.
 * Used by Screen, so every page gets the behaviour without repeating it in
 * each Reveal: the first visit animates, coming back to the same page does not.
 */
export function ScreenEntrance({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const firstVisit = useRef<boolean | null>(null);
  if (firstVisit.current === null) firstVisit.current = !seenScreens.has(pathname);

  useEffect(() => {
    seenScreens.add(pathname);
  }, [pathname]);

  return <EntranceContext.Provider value={firstVisit.current}>{children}</EntranceContext.Provider>;
}

/**
 * Soft entrance for screen content: fades in while rising a few pixels, with
 * each section of a page starting `motion.stagger` after the one above it.
 * Native-driver only, so it costs nothing on the JS thread. Reduced motion, and
 * any visit after the first, shows the content immediately.
 */
export function Reveal({
  children,
  delay = 0,
  offset = 12,
  duration = motion.emphasis,
  style,
}: {
  children: ReactNode;
  delay?: number;
  offset?: number;
  duration?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const { reduceMotion } = useTheme();
  const animate = useContext(EntranceContext);
  const progress = useRef(new Animated.Value(animate && !reduceMotion ? 0 : 1)).current;

  useEffect(() => {
    if (!animate || reduceMotion) {
      progress.setValue(1);
      return undefined;
    }
    const animation = Animated.timing(progress, {
      toValue: 1,
      duration,
      delay,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    });
    animation.start();
    return () => animation.stop();
  }, [animate, progress, delay, duration, reduceMotion]);

  return (
    <Animated.View
      style={[
        {
          opacity: progress,
          transform: [
            {
              translateY: progress.interpolate({
                inputRange: [0, 1],
                outputRange: [offset, 0],
              }),
            },
          ],
        },
        style,
      ]}
    >
      {children}
    </Animated.View>
  );
}
