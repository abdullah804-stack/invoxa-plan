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

/**
 * A designed empty state: the accent behind the icon, one warm sentence and
 * one button. Never "No data": a new user should be able to read this and know
 * exactly what happens next.
 */
export function EmptyState({
  title,
  message,
  icon = 'sparkles-outline',
  actionTitle,
  onAction,
}: EmptyStateProps) {
  const { colors } = useTheme();

  return (
    <View style={[styles.box, { borderColor: colors.border, backgroundColor: colors.surface }]}>
      <View style={[styles.mark, { backgroundColor: colors.neonSoft, borderColor: colors.neon }]}>
        <Ionicons name={icon} size={22} color={colors.neonText} />
      </View>
      <Text style={[styles.title, { color: colors.text }]}>{title}</Text>
      <Text style={[styles.message, { color: colors.textMuted }]}>{message}</Text>
      {actionTitle && onAction ? (
        <Button title={actionTitle} onPress={onAction} variant="primary" style={styles.action} />
      ) : null}
    </View>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry: () => void }) {
  const { colors } = useTheme();

  return (
    <View style={[styles.box, { borderColor: colors.border, backgroundColor: colors.surface }]}>
      <View
        style={[styles.mark, { backgroundColor: colors.dangerSoft, borderColor: colors.danger }]}
      >
        <Ionicons name="alert-circle-outline" size={22} color={colors.danger} />
      </View>
      <Text style={[styles.title, { color: colors.text }]}>That did not go through</Text>
      <Text style={[styles.message, { color: colors.textMuted }]}>{message}</Text>
      <Button title="Try again" onPress={onRetry} variant="secondary" style={styles.action} />
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    borderRadius: radius.card,
    borderWidth: 1,
    padding: spacing.lg,
    alignItems: 'flex-start',
    gap: spacing.sm,
  },
  mark: {
    width: 46,
    height: 46,
    borderRadius: radius.pill,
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
