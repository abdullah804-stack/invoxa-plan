import { formatMoney } from '@invoxa/shared';
import { StyleSheet, Text, View } from 'react-native';
import type { WeekDigest } from '../../api/week';
import { Card } from '../../components/Card';
import { Sparkline } from '../../components/Sparkline';
import { StatTile } from '../../components/StatTile';
import { spacing, typeScale } from '../../theme/tokens';
import { useTheme } from '../../theme/ThemeProvider';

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

/**
 * The second page of the money carousel: the last seven days in three numbers,
 * with the six-week collection shape under them. It keeps the same size while
 * the digest loads, so the page does not jump when the numbers arrive.
 */
export function WeekPage({ digest, weekly }: { digest: WeekDigest | undefined; weekly: number[] }) {
  const { colors } = useTheme();

  return (
    <Card style={styles.card}>
      <View style={styles.top}>
        <Text style={[typeScale.eyebrow, { color: colors.textMuted }]}>This week</Text>
        <Text style={[typeScale.eyebrow, { color: colors.textMuted }]}>
          {digest?.currency ?? ''}
        </Text>
      </View>

      <View style={styles.stats}>
        <StatTile
          label="Received"
          value={digest ? formatMoney(digest.received, digest.currency) : '—'}
        />
        <StatTile
          label="Billed"
          value={digest ? formatMoney(digest.billed, digest.currency) : '—'}
        />
        <StatTile label="Late" value={digest ? String(digest.overdue.count) : '—'} />
      </View>

      <View style={styles.spark}>
        <Sparkline values={weekly} height={28} label="Money collected over the last six weeks" />
        <Text style={[styles.sparkLabel, { color: colors.textMuted }]}>
          Collected, last 6 weeks
        </Text>
      </View>

      <Text style={[typeScale.small, { color: colors.textMuted }]} numberOfLines={2}>
        {digest ? sentenceFor(digest) : 'Your week fills in as invoices go out and get paid.'}
      </Text>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: {
    flex: 1,
    justifyContent: 'space-between',
    gap: spacing.sm,
    padding: spacing.lg,
  },
  top: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  stats: {
    flexDirection: 'row',
    gap: spacing.md,
  },
  spark: {
    gap: spacing.xs,
  },
  sparkLabel: {
    ...typeScale.tiny,
    letterSpacing: 0.4,
  },
});
