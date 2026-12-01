import { Pressable, StyleSheet, Text, View } from 'react-native';
import { spacing, typeScale } from '../theme/tokens';
import { useTheme } from '../theme/ThemeProvider';

/**
 * One shape for every section title: a strong title on the left, either a quiet
 * count or one text action on the right. Screens stop inventing their own
 * spacing and the page reads top to bottom without surprises.
 */
export function SectionHeader({
  title,
  meta,
  actionLabel,
  onAction,
}: {
  title: string;
  meta?: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  const { colors } = useTheme();

  return (
    <View style={styles.row}>
      <Text style={[styles.title, { color: colors.text }]} numberOfLines={1}>
        {title}
      </Text>
      <View style={styles.right}>
        {meta ? <Text style={[typeScale.eyebrow, { color: colors.textMuted }]}>{meta}</Text> : null}
        {actionLabel && onAction ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={actionLabel}
            onPress={onAction}
            hitSlop={10}
            style={({ pressed }) => (pressed ? styles.pressed : null)}
          >
            <Text style={[styles.action, { color: colors.textMuted }]}>{actionLabel}</Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
    minHeight: 28,
  },
  title: {
    ...typeScale.section,
    flexShrink: 1,
  },
  right: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  action: {
    ...typeScale.small,
  },
  pressed: {
    opacity: 0.6,
  },
});
