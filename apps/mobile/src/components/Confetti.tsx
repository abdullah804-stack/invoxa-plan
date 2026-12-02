import { useEffect, useRef } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import { useTheme } from '../theme/ThemeProvider';

const PARTICLES = 18;

/**
 * A short accent burst for a real moment: an invoice paid, a first invoice
 * sent. It never blocks a tap, and reduced motion skips it entirely.
 */
export function Confetti({ active, onDone }: { active: boolean; onDone?: () => void }) {
  const { colors, reduceMotion } = useTheme();
  const progress = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!active) return undefined;
    if (reduceMotion) {
      onDone?.();
      return undefined;
    }
    progress.setValue(0);
    const animation = Animated.timing(progress, {
      toValue: 1,
      duration: 1100,
      easing: Easing.out(Easing.quad),
      useNativeDriver: true,
    });
    animation.start(({ finished }) => {
      if (finished) onDone?.();
    });
    return () => animation.stop();
  }, [active, onDone, progress, reduceMotion]);

  if (!active || reduceMotion) return null;

  return (
    <View pointerEvents="none" style={styles.host}>
      {Array.from({ length: PARTICLES }, (_, index) => {
        const direction = index % 2 === 0 ? 1 : -1;
        const spread = (18 + ((index * 13) % 96)) * direction;
        const drop = 60 + ((index * 29) % 110);
        const rotateStart = `${(index * 23) % 60}deg`;
        const rotateEnd = `${240 + ((index * 47) % 220)}deg`;
        return (
          <Animated.View
            key={index}
            style={[
              styles.particle,
              {
                backgroundColor: index % 3 === 0 ? colors.neon : colors.neonText,
                opacity: progress.interpolate({
                  inputRange: [0, 0.12, 0.7, 1],
                  outputRange: [0, 1, 0.9, 0],
                }),
                transform: [
                  {
                    translateX: progress.interpolate({
                      inputRange: [0, 1],
                      outputRange: [0, spread],
                    }),
                  },
                  {
                    translateY: progress.interpolate({
                      inputRange: [0, 0.35, 1],
                      outputRange: [0, -40 - (index % 4) * 12, drop],
                    }),
                  },
                  {
                    rotate: progress.interpolate({
                      inputRange: [0, 1],
                      outputRange: [rotateStart, rotateEnd],
                    }),
                  },
                ],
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
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 20,
  },
  particle: {
    position: 'absolute',
    width: 5,
    height: 10,
    borderRadius: 2,
  },
});
