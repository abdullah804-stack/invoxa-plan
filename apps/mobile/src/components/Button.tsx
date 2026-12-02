import { Ionicons } from '@expo/vector-icons';
import { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Pressable,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { motion, radius, spacing, typeScale } from '../theme/tokens';
import { useTheme } from '../theme/ThemeProvider';

type IconName = React.ComponentProps<typeof Ionicons>['name'];
type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';

interface ButtonProps {
  title: string;
  onPress: () => void;
  variant?: Variant;
  /** A leading glyph for the destination or the action, never decoration. */
  icon?: IconName;
  loading?: boolean;
  /** True once an action finished, so the button can show a check before it moves on. */
  done?: boolean;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  accessibilityHint?: string;
}

export function Button({
  title,
  onPress,
  variant = 'primary',
  icon,
  loading = false,
  done = false,
  disabled = false,
  style,
  accessibilityHint,
}: ButtonProps) {
  const { colors, reduceMotion } = useTheme();
  const scale = useRef(new Animated.Value(1)).current;
  const [settled, setSettled] = useState(false);
  const inactive = disabled || loading;

  useEffect(() => {
    if (!done) {
      setSettled(false);
      return;
    }
    setSettled(true);
    const timer = setTimeout(() => setSettled(false), 900);
    return () => clearTimeout(timer);
  }, [done]);

  const background =
    variant === 'primary'
      ? colors.neon
      : variant === 'danger'
        ? colors.dangerSoft
        : variant === 'secondary'
          ? colors.surfaceMuted
          : 'transparent';
  const textColor =
    variant === 'primary' ? colors.onNeon : variant === 'danger' ? colors.danger : colors.text;

  const springTo = (toValue: number) => {
    if (reduceMotion) return;
    Animated.spring(scale, {
      toValue,
      useNativeDriver: true,
      ...motion.spring,
    }).start();
  };

  return (
    <Animated.View style={[{ transform: [{ scale }] }, style]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={title}
        accessibilityHint={accessibilityHint}
        accessibilityState={{ disabled: inactive, busy: loading }}
        onPress={onPress}
        onPressIn={() => springTo(0.97)}
        onPressOut={() => springTo(1)}
        disabled={inactive}
        style={[
          styles.base,
          {
            backgroundColor: background,
            borderColor:
              variant === 'ghost' || variant === 'secondary'
                ? colors.border
                : variant === 'danger'
                  ? colors.dangerSoft
                  : background,
            opacity: inactive ? 0.5 : 1,
          },
        ]}
      >
        {loading ? (
          <ActivityIndicator color={textColor} />
        ) : (
          <View style={styles.inner}>
            {settled ? (
              <Ionicons name="checkmark" size={17} color={textColor} />
            ) : icon ? (
              <Ionicons name={icon} size={17} color={textColor} />
            ) : null}
            {/* Two lines so a large accessibility font size wraps instead of
                cutting the action's name off. */}
            <Text style={[styles.label, { color: textColor }]} numberOfLines={2}>
              {title}
            </Text>
          </View>
        )}
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  base: {
    minHeight: 52,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.sm,
    borderWidth: 1,
  },
  label: {
    ...typeScale.bodyStrong,
    textAlign: 'center',
    letterSpacing: 0.2,
    flexShrink: 1,
  },
  inner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
  },
});
