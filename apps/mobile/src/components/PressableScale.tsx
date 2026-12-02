import { useRef, type ReactNode } from 'react';
import {
  Animated,
  Pressable,
  type AccessibilityRole,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { motion } from '../theme/tokens';
import { useTheme } from '../theme/ThemeProvider';

interface PressableScaleProps {
  children: ReactNode;
  onPress?: () => void;
  onLongPress?: () => void;
  style?: StyleProp<ViewStyle>;
  /** How far the element shrinks on press; 0.97 for buttons, 0.94 for tiles. */
  scaleTo?: number;
  disabled?: boolean;
  accessibilityLabel?: string;
  accessibilityHint?: string;
  accessibilityRole?: AccessibilityRole;
  accessibilityState?: { disabled?: boolean; busy?: boolean; selected?: boolean };
  hitSlop?: number;
}

/**
 * The one press behaviour in the app: shrink slightly, spring back. Animates
 * only transform, so it runs on the native driver, and does nothing at all
 * when the phone asks for reduced motion.
 */
export function PressableScale({
  children,
  onPress,
  onLongPress,
  style,
  scaleTo = 0.97,
  disabled = false,
  accessibilityLabel,
  accessibilityHint,
  accessibilityRole = 'button',
  accessibilityState,
  hitSlop,
}: PressableScaleProps) {
  const { reduceMotion } = useTheme();
  const scale = useRef(new Animated.Value(1)).current;

  const springTo = (toValue: number) => {
    if (reduceMotion) {
      scale.setValue(1);
      return;
    }
    Animated.spring(scale, {
      toValue,
      useNativeDriver: true,
      ...motion.spring,
    }).start();
  };

  return (
    <Animated.View style={[style, { transform: [{ scale }] }]}>
      <Pressable
        accessibilityRole={accessibilityRole}
        accessibilityLabel={accessibilityLabel}
        accessibilityHint={accessibilityHint}
        accessibilityState={accessibilityState}
        onPress={onPress}
        onLongPress={onLongPress}
        onPressIn={() => springTo(scaleTo)}
        onPressOut={() => springTo(1)}
        disabled={disabled}
        hitSlop={hitSlop}
      >
        {children}
      </Pressable>
    </Animated.View>
  );
}
