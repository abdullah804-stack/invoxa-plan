import { formatMoney } from '@invoxa/shared';
import { StyleSheet, Text, View } from 'react-native';
import type { WeekDigest } from '../api/week';
import { radius, spacing, typeScale } from '../theme/tokens';
import { useTheme } from '../theme/ThemeProvider';

function sentenceFor(digest: WeekDigest): string {
  const money = (amount: number) => formatMoney(amount, digest.currency);
  if (digest.overdue.count > 0 && digest.topLate) {
    const name = digest.topLate.clientName ?? 'A client';
    const days = digest.topLate.daysLate;
    const late = days === 1 ? '1 day late' : days === 0 ? 'due today' : `${days} days late`;
    return `${name} owes ${money(digest.topLate.amount)} and is ${late}.`;
  }
  if (digest.outstanding > 0) {
    return `Nothing is late. ${money(digest.outstanding)} is still to come in.`;
  }
  return 'Nothing is owed right now. Good week.';
}

/** The Monday card: last seven days, in one glance. */
export function WeekCard({ digest }: { digest: WeekDigest }) {
  const { colors } = useTheme();
  const stats = [
    { label: 'Received', value: formatMoney(digest.received, digest.currency) },
    { label: 'Billed', value: formatMoney(digest.billed, digest.currency) },
    { label: 'Late', value: String(digest.overdue.count) },
  ];

  return (
    <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
      <Text style={[typeScale.eyebrow, { color: colors.textMuted }]}>This week</Text>
      <View style={styles.stats}>
        {stats.map((stat) => (
          <View key={stat.label} style={styles.stat}>
            <Text style={[styles.value, { color: colors.text }]} numberOfLines={1}>
              {stat.value}
            </Text>
            <Text style={[typeScale.eyebrow, { color: colors.textMuted }]}>{stat.label}</Text>
          </View>
        ))}
      </View>
      <Text style={[styles.sentence, { color: colors.textMuted }]}>{sentenceFor(digest)}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderWidth: 1,
    borderRadius: radius.lg,
    padding: spacing.lg,
    gap: spacing.md,
  },
  stats: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  stat: {
    flex: 1,
    gap: 3,
  },
  value: {
    ...typeScale.section,
  },
  sentence: {
    ...typeScale.small,
  },
});
