import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, Text, View } from 'react-native';
import { radius, spacing, typeScale } from '../theme/tokens';
import { useTheme } from '../theme/ThemeProvider';
import { Button } from './Button';

type IconName = React.ComponentProps<typeof Ionicons>['name'];

interface EmptyStateProps {
  title: string;
  message: string;
  /** A glyph that says what is missing, never decoration. */
  icon?: IconName;
  actionTitle?: string;
  onAction?: () => void;
}

export function EmptyState({
  title,
  message,
  icon = 'file-tray-outline',
  actionTitle,
  onAction,
}: EmptyStateProps) {
  const { colors } = useTheme();

  return (
    <View style={[styles.box, { borderColor: colors.border, backgroundColor: colors.surface }]}>
      <View
        style={[styles.mark, { backgroundColor: colors.accentSoft, borderColor: colors.border }]}
      >
        <Ionicons name={icon} size={20} color={colors.text} />
      </View>
      <Text style={[styles.title, { color: colors.text }]}>{title}</Text>
      <Text style={[styles.message, { color: colors.textMuted }]}>{message}</Text>
      {actionTitle && onAction ? (
        <Button title={actionTitle} onPress={onAction} variant="secondary" style={styles.action} />
      ) : null}
    </View>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry: () => void }) {
  const { colors } = useTheme();

  return (
    <View style={[styles.box, { borderColor: colors.danger, backgroundColor: colors.dangerSoft }]}>
      <View style={[styles.mark, { backgroundColor: colors.surface, borderColor: colors.danger }]}>
        <Ionicons name="alert-circle-outline" size={20} color={colors.danger} />
      </View>
      <Text style={[styles.title, { color: colors.text }]}>Something went wrong</Text>
      <Text style={[styles.message, { color: colors.text }]}>{message}</Text>
      <Button title="Try again" onPress={onRetry} variant="secondary" style={styles.action} />
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    borderRadius: radius.lg,
    borderWidth: 1,
    padding: spacing.lg,
    alignItems: 'flex-start',
    gap: spacing.sm,
  },
  mark: {
    width: 44,
    height: 44,
    borderRadius: radius.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.xs,
  },
  title: {
    ...typeScale.section,
  },
  message: {
    ...typeScale.body,
  },
  action: {
    marginTop: spacing.xs,
    alignSelf: 'stretch',
  },
});
