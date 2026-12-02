import { Ionicons } from '@expo/vector-icons';
import { useEffect, useRef, useState } from 'react';
import { Animated, Easing, StyleSheet, Text, View } from 'react-native';
import { motion, radius, spacing, typeScale } from '../theme/tokens';
import { useTheme } from '../theme/ThemeProvider';
import { PressableScale } from './PressableScale';

type IconName = React.ComponentProps<typeof Ionicons>['name'];

/**
 * A quick action: a thin accent ring around a glyph, with its name below. A
 * long press explains what the action does in a small tooltip, so the row can
 * stay quiet without hiding anything.
 */
export function QuickChip({
  icon,
  label,
  hint,
  onPress,
}: {
  icon: IconName;
  label: string;
  hint?: string;
  onPress: () => void;
}) {
  const { colors, reduceMotion } = useTheme();
  const [showHint, setShowHint] = useState(false);
  const tooltip = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!showHint) return;
    const timer = setTimeout(() => setShowHint(false), 2200);
    return () => clearTimeout(timer);
  }, [showHint]);

  useEffect(() => {
    Animated.timing(tooltip, {
      toValue: showHint ? 1 : 0,
      duration: reduceMotion ? 0 : motion.micro,
      easing: Easing.out(Easing.quad),
      useNativeDriver: true,
    }).start();
  }, [reduceMotion, showHint, tooltip]);

  return (
    <View style={styles.host}>
      {showHint && hint ? (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.tooltip,
            {
              backgroundColor: colors.surfaceMuted,
              borderColor: colors.border,
              opacity: tooltip,
              transform: [
                { translateY: tooltip.interpolate({ inputRange: [0, 1], outputRange: [4, 0] }) },
              ],
            },
          ]}
        >
          <Text style={[styles.tooltipText, { color: colors.text }]} numberOfLines={3}>
            {hint}
          </Text>
        </Animated.View>
      ) : null}
      <PressableScale
        scaleTo={0.92}
        onPress={onPress}
        onLongPress={() => (hint ? setShowHint(true) : undefined)}
        accessibilityLabel={hint ? `${label}. ${hint}` : label}
        style={styles.press}
      >
        <View style={[styles.ring, { borderColor: colors.neon, backgroundColor: colors.surface }]}>
          <Ionicons name={icon} size={20} color={colors.neonText} />
        </View>
      </PressableScale>
      <Text style={[styles.label, { color: colors.textMuted }]} numberOfLines={2}>
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  host: {
    width: 72,
    alignItems: 'center',
    gap: spacing.xs + 2,
  },
  press: {
    width: 56,
    height: 56,
  },
  ring: {
    width: 56,
    height: 56,
    borderRadius: radius.pill,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: {
    ...typeScale.small,
    fontSize: 11,
    lineHeight: 14,
    textAlign: 'center',
  },
  tooltip: {
    position: 'absolute',
    bottom: 78,
    width: 148,
    left: -38,
    padding: spacing.sm,
    borderRadius: radius.md,
    borderWidth: 1,
    zIndex: 10,
  },
  tooltipText: {
    ...typeScale.small,
    fontSize: 11,
    lineHeight: 15,
  },
});
