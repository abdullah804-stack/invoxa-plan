import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { Animated, Easing, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { motion, radius, spacing, typeScale } from '../theme/tokens';
import { useTheme } from '../theme/ThemeProvider';

interface ToastOptions {
  message: string;
  /** Shown as a text button, e.g. Undo. */
  actionLabel?: string;
  onAction?: () => void;
  /** Danger keeps the message but tints the action. */
  tone?: 'default' | 'danger';
}

interface ToastValue {
  show: (options: ToastOptions) => void;
}

const ToastContext = createContext<ToastValue | null>(null);

/**
 * One toast at a time, above the tab bar. It is the only way the app says
 * "saved", "sent" or "deleted", and the undo action lives here so a destructive
 * tap never needs a second dialog.
 */
export function ToastProvider({ children }: { children: ReactNode }) {
  const { colors, reduceMotion } = useTheme();
  const insets = useSafeAreaInsets();
  const [toast, setToast] = useState<ToastOptions | null>(null);
  const opacity = useRef(new Animated.Value(0)).current;
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const hide = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    Animated.timing(opacity, {
      toValue: 0,
      duration: reduceMotion ? 0 : motion.micro,
      useNativeDriver: true,
    }).start(() => setToast(null));
  }, [opacity, reduceMotion]);

  const show = useCallback(
    (next: ToastOptions) => {
      if (timer.current) clearTimeout(timer.current);
      setToast(next);
      Animated.timing(opacity, {
        toValue: 1,
        duration: reduceMotion ? 0 : motion.standard,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }).start();
      timer.current = setTimeout(hide, next.actionLabel ? 6000 : 3200);
    },
    [hide, opacity, reduceMotion],
  );

  useEffect(() => () => (timer.current ? clearTimeout(timer.current) : undefined), []);

  return (
    <ToastContext.Provider value={{ show }}>
      {children}
      {toast ? (
        <Animated.View
          pointerEvents="box-none"
          style={[
            styles.host,
            {
              bottom: insets.bottom + 78,
              opacity,
              transform: [
                { translateY: opacity.interpolate({ inputRange: [0, 1], outputRange: [12, 0] }) },
              ],
            },
          ]}
        >
          <View
            style={[
              styles.toast,
              { backgroundColor: colors.inverse, borderColor: colors.inverseBorder },
            ]}
            accessibilityLiveRegion="polite"
          >
            <Text style={[styles.message, { color: colors.onInverse }]} numberOfLines={3}>
              {toast.message}
            </Text>
            {toast.actionLabel && toast.onAction ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={toast.actionLabel}
                hitSlop={10}
                onPress={() => {
                  toast.onAction?.();
                  hide();
                }}
              >
                <Text
                  style={[
                    styles.action,
                    { color: toast.tone === 'danger' ? colors.danger : colors.neon },
                  ]}
                >
                  {toast.actionLabel}
                </Text>
              </Pressable>
            ) : null}
          </View>
        </Animated.View>
      ) : null}
    </ToastContext.Provider>
  );
}

export function useToast(): ToastValue {
  const context = useContext(ToastContext);
  if (!context) return { show: () => undefined };
  return context;
}

const styles = StyleSheet.create({
  host: {
    position: 'absolute',
    left: spacing.gutter,
    right: spacing.gutter,
  },
  toast: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    borderRadius: radius.card,
    borderWidth: 1,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
  },
  message: {
    ...typeScale.body,
    flex: 1,
  },
  action: {
    ...typeScale.bodyStrong,
  },
});
