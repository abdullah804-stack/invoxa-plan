import { formatMoney } from '@invoxa/shared';
import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Card } from '../../components/Card';
import { Money } from '../../components/Money';
import { ProgressRing } from '../../components/ProgressRing';
import { StatTile } from '../../components/StatTile';
import { spacing, typeScale } from '../../theme/tokens';
import { useTheme } from '../../theme/ThemeProvider';
import type { CurrencySummary } from '../../api/types';

/**
 * The one number that matters: what is still owed. It counts up on load, and
 * the ring shows how much of everything billed has come in. Billed, Paid and
 * Overdue sit underneath in one row; the weekly digest is the next page of the
 * same carousel, and `footer` holds the currency switch when there is more than
 * one.
 */
export function MoneyHero({
  summary,
  language,
  footer,
}: {
  summary: CurrencySummary;
  language: string;
  footer?: ReactNode;
}) {
  const { colors } = useTheme();
  const share = summary.billed > 0 ? Math.min(1, summary.paid / summary.billed) : 0;
  const percent = Math.round(share * 100);

  return (
    <Card hero style={styles.card}>
      <View style={styles.top}>
        <View style={styles.topText}>
          <Text style={[typeScale.eyebrow, { color: colors.inverseMuted }]}>
            Outstanding · {summary.currency}
          </Text>
          <Money
            amount={summary.outstanding}
            currency={summary.currency}
            size="hero"
            tone="inverse"
            animate
            language={language}
          />
        </View>
        <ProgressRing
          progress={share}
          size={72}
          stroke={3}
          label={`${percent}% of everything billed has been collected`}
        >
          <Text style={[styles.ringValue, { color: colors.onInverse }]}>{percent}%</Text>
          <Text style={[styles.ringLabel, { color: colors.inverseMuted }]}>in</Text>
        </ProgressRing>
      </View>

      <View style={[styles.stats, { borderTopColor: colors.inverseBorder }]}>
        <StatTile
          inverse
          label="Billed"
          value={formatMoney(summary.billed, summary.currency, language)}
        />
        <StatTile
          inverse
          label="Paid"
          value={formatMoney(summary.paid, summary.currency, language)}
        />
        <StatTile
          inverse
          label="Overdue"
          value={formatMoney(summary.overdue, summary.currency, language)}
        />
      </View>

      {footer}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: {
    flex: 1,
    justifyContent: 'space-between',
    gap: spacing.md,
    padding: spacing.gutter,
  },
  top: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  topText: {
    flex: 1,
    gap: spacing.xs,
  },
  ringValue: {
    ...typeScale.bodyStrong,
  },
  ringLabel: {
    ...typeScale.tiny,
    letterSpacing: 0.4,
  },
  stats: {
    flexDirection: 'row',
    gap: spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: spacing.md,
  },
});
