import type { ReactNode } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { spacing } from '../theme/tokens';
import { useTheme } from '../theme/ThemeProvider';

/**
 * Every screen with a text field uses this instead of a bare ScrollView.
 *
 * Android's edge-to-edge mode stops the system shrinking the window for the
 * keyboard, so the padding behaviour has to do the work on both platforms:
 * the container loses exactly the keyboard's height and the scroll view can
 * then bring the focused field, and the button below it, into view.
 */
export function FormScreen({
  children,
  contentStyle,
  footer,
  keyboardVerticalOffset = 0,
}: {
  children: ReactNode;
  contentStyle?: StyleProp<ViewStyle>;
  /** A pinned bar below the scroll area; it rides above the keyboard. */
  footer?: ReactNode;
  keyboardVerticalOffset?: number;
}) {
  const { colors } = useTheme();

  return (
    <SafeAreaView
      edges={['top', 'left', 'right']}
      style={[styles.screen, { backgroundColor: colors.background }]}
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        keyboardVerticalOffset={keyboardVerticalOffset}
        style={styles.flex}
      >
        <ScrollView
          style={styles.flex}
          contentContainerStyle={[styles.content, contentStyle]}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
          showsVerticalScrollIndicator={false}
          automaticallyAdjustKeyboardInsets
        >
          {children}
        </ScrollView>
        {footer}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  flex: {
    flex: 1,
  },
  content: {
    paddingHorizontal: spacing.gutter,
    paddingTop: spacing.lg,
    paddingBottom: spacing.xxl + spacing.xl,
    gap: spacing.lg,
  },
});
