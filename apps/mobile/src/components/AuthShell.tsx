import { APP_NAME, APP_TAGLINE } from '@invoxa/shared';
import { Ionicons } from '@expo/vector-icons';
import { useEffect, useRef, type ReactNode } from 'react';
import {
  AccessibilityInfo,
  Animated,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import logoOnLight from '../../assets/brand/icon-black-on-white.png';
import logoOnDark from '../../assets/icon.png';
import { radius, spacing, typeScale } from '../theme/tokens';
import { useTheme } from '../theme/ThemeProvider';
import { Screen } from './Screen';

interface AuthShellProps {
  children: ReactNode;
  /** One muted line under the tagline saying what this screen does. */
  blurb?: string;
  onBack?: () => void;
}

/**
 * The one layout behind welcome, sign in and sign up: the mark, the name and the
 * pitch sit in the middle of the screen and come in with a short staggered rise,
 * and everything a person taps lives at the bottom, within reach of a thumb.
 */
export function AuthShell({ children, blurb, onBack }: AuthShellProps) {
  const { colors, theme } = useTheme();

  const mark = useRef(new Animated.Value(0)).current;
  const name = useRef(new Animated.Value(0)).current;
  const pitch = useRef(new Animated.Value(0)).current;
  const detail = useRef(new Animated.Value(0)).current;
  const footer = useRef(new Animated.Value(0)).current;
  const breathe = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    let active = true;

    const entrance = Animated.stagger(110, [
      Animated.timing(mark, { toValue: 1, duration: 460, useNativeDriver: true }),
      Animated.timing(name, { toValue: 1, duration: 420, useNativeDriver: true }),
      Animated.timing(pitch, { toValue: 1, duration: 420, useNativeDriver: true }),
      Animated.timing(detail, { toValue: 1, duration: 420, useNativeDriver: true }),
      Animated.timing(footer, { toValue: 1, duration: 420, useNativeDriver: true }),
    ]);

    const pulse = Animated.loop(
      Animated.sequence([
        Animated.timing(breathe, { toValue: 1, duration: 2400, useNativeDriver: true }),
        Animated.timing(breathe, { toValue: 0, duration: 2400, useNativeDriver: true }),
      ]),
    );

    void AccessibilityInfo.isReduceMotionEnabled()
      .catch(() => false)
      .then((reduceMotion) => {
        if (!active) return;
        if (reduceMotion) {
          for (const value of [mark, name, pitch, detail, footer]) value.setValue(1);
          return;
        }
        entrance.start();
        pulse.start();
      });

    return () => {
      active = false;
      entrance.stop();
      pulse.stop();
    };
  }, [mark, name, pitch, detail, footer, breathe]);

  // The mark rises in with the rest of the block and keeps a slow breath, so the
  // middle of the screen has life without anything bouncing.
  const markScale = Animated.multiply(
    mark.interpolate({ inputRange: [0, 1], outputRange: [0.88, 1] }),
    breathe.interpolate({ inputRange: [0, 1], outputRange: [1, 1.035] }),
  );

  const rise = (value: Animated.Value) => ({
    opacity: value,
    transform: [{ translateY: value.interpolate({ inputRange: [0, 1], outputRange: [16, 0] }) }],
  });

  return (
    <Screen edges={['top', 'bottom', 'left', 'right']} glow>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <ScrollView
          contentContainerStyle={styles.scroll}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
          automaticallyAdjustKeyboardInsets
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.body}>
            {onBack ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Back"
                onPress={onBack}
                style={styles.back}
                hitSlop={12}
              >
                <Ionicons name="chevron-back" size={24} color={colors.text} />
              </Pressable>
            ) : null}

            <View style={styles.hero}>
              <Animated.View style={[styles.markWrap, rise(mark)]}>
                <Animated.View style={{ transform: [{ scale: markScale }] }}>
                  <Image
                    source={theme === 'dark' ? logoOnDark : logoOnLight}
                    style={styles.mark}
                    resizeMode="contain"
                    accessibilityRole="image"
                    accessibilityLabel={`${APP_NAME} logo`}
                  />
                </Animated.View>
              </Animated.View>

              <Animated.View style={rise(name)}>
                <Text style={[styles.name, { color: colors.text }]}>{APP_NAME}</Text>
              </Animated.View>

              <Animated.View style={rise(pitch)}>
                <Text style={[styles.pitch, { color: colors.text }]}>{APP_TAGLINE}</Text>
              </Animated.View>

              {blurb ? (
                <Animated.View style={rise(detail)}>
                  <Text style={[styles.blurb, { color: colors.textMuted }]}>{blurb}</Text>
                </Animated.View>
              ) : null}
            </View>

            <Animated.View style={[styles.footer, rise(footer)]}>{children}</Animated.View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  scroll: {
    flexGrow: 1,
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.sm,
    paddingBottom: spacing.lg,
  },
  body: {
    flex: 1,
    width: '100%',
    maxWidth: 460,
    alignSelf: 'center',
    gap: spacing.lg,
  },
  back: {
    width: 40,
    height: 40,
    justifyContent: 'center',
    marginLeft: -spacing.sm,
  },
  hero: {
    flex: 1,
    minHeight: 240,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
  },
  markWrap: {
    marginBottom: spacing.md,
  },
  mark: {
    width: 76,
    height: 76,
    borderRadius: radius.xl,
  },
  name: {
    ...typeScale.display,
  },
  pitch: {
    ...typeScale.section,
    textAlign: 'center',
  },
  blurb: {
    ...typeScale.body,
    textAlign: 'center',
    marginTop: spacing.sm,
    maxWidth: 320,
  },
  footer: {
    gap: spacing.sm,
  },
});
