import { StyleSheet, Text, View } from 'react-native';
import { PressableScale } from '../../components/PressableScale';
import { radius, spacing, typeScale } from '../../theme/tokens';
import { useTheme } from '../../theme/ThemeProvider';

/**
 * One sentence written from the data, with the one action it implies. This is
 * the app talking to the owner instead of showing a table of everything.
 */
export function SmartLine({
  message,
  actionLabel,
  onAction,
}: {
  message: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  const { colors } = useTheme();

  return (
    <View
      style={[
        styles.row,
        { backgroundColor: colors.surface, borderColor: colors.border },
      ]}
    >
      <View style={[styles.dot, { backgroundColor: colors.neon }]} />
      <Text style={[styles.message, { color: colors.text }]} numberOfLines={3}>
        {message}
      </Text>
      {actionLabel && onAction ? (
        <PressableScale
          onPress={onAction}
          scaleTo={0.94}
          accessibilityLabel={actionLabel}
          style={styles.action}
        >
          <View style={[styles.actionPill, { backgroundColor: colors.neonSoft }]}>
            <Text style={[styles.actionText, { color: colors.neonText }]}>{actionLabel}</Text>
          </View>
        </PressableScale>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    borderRadius: radius.card,
    borderWidth: 1,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: radius.pill,
  },
  message: {
    ...typeScale.small,
    flex: 1,
  },
  action: {
    maxWidth: 130,
  },
  actionPill: {
    borderRadius: radius.pill,
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
  },
  actionText: {
    ...typeScale.small,
    fontSize: 12,
  },
});
