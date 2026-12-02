import { StyleSheet, Text, View } from 'react-native';
import { PressableScale } from '../../components/PressableScale';
import { SectionHeader } from '../../components/SectionHeader';
import { radius, spacing, typeScale } from '../../theme/tokens';
import { useTheme } from '../../theme/ThemeProvider';

export interface NextActionItem {
  key: string;
  message: string;
  amount?: string;
  actionLabel?: string;
  onAction?: () => void;
  onPress: () => void;
}

function NextCard({ item }: { item: NextActionItem }) {
  const { colors } = useTheme();

  return (
    <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
      <PressableScale
        onPress={item.onPress}
        scaleTo={0.99}
        accessibilityLabel={`${item.message}${item.amount ? `. ${item.amount}` : ''}`}
        style={styles.main}
      >
        <View style={[styles.marker, { backgroundColor: colors.warning }]} />
        <View style={styles.copy}>
          <Text style={[styles.message, { color: colors.text }]} numberOfLines={2}>{item.message}</Text>
          {item.amount ? <Text style={[styles.amount, { color: colors.text }]}>{item.amount}</Text> : null}
        </View>
      </PressableScale>
      {item.actionLabel && item.onAction ? (
        <PressableScale onPress={item.onAction} scaleTo={0.96} accessibilityRole="button" accessibilityLabel={item.actionLabel}>
          <View style={[styles.action, { backgroundColor: colors.neonSoft }]}>
            <Text style={[styles.actionText, { color: colors.neonText }]}>{item.actionLabel}</Text>
          </View>
        </PressableScale>
      ) : null}
    </View>
  );
}

/** A short, readable action list. Every important item is visible without swiping. */
export function NextActions({ items }: { items: NextActionItem[] }) {
  if (items.length === 0) return null;
  const { colors } = useTheme();

  return (
    <View style={styles.section}>
      <SectionHeader title={items.length === 1 && !items[0]?.amount ? 'Your next move' : 'Needs attention'} meta={String(items.length)} />
      <Text style={[styles.subtitle, { color: colors.textMuted }]}>The most useful things to take care of next.</Text>
      <View style={styles.list}>
        {items.slice(0, 3).map((item) => <NextCard key={item.key} item={item} />)}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: spacing.xs },
  subtitle: { ...typeScale.small, marginBottom: spacing.xs },
  list: { gap: spacing.sm },
  card: {
    minHeight: 76,
    borderRadius: radius.card,
    borderWidth: 1,
    padding: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  main: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  marker: { width: 4, alignSelf: 'stretch', borderRadius: radius.pill },
  copy: { flex: 1, gap: 3 },
  message: { ...typeScale.body, fontSize: 14, lineHeight: 19 },
  amount: { ...typeScale.bodyStrong },
  action: { borderRadius: radius.pill, paddingHorizontal: spacing.md, paddingVertical: spacing.sm },
  actionText: { ...typeScale.small, fontSize: 12 },
});
