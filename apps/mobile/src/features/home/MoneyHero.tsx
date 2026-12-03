import { formatMoney } from '@invoxa/shared';
import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Card } from '../../components/Card';
import { Money } from '../../components/Money';
import { StatTile } from '../../components/StatTile';
import { spacing, typeScale } from '../../theme/tokens';
import { useTheme } from '../../theme/ThemeProvider';
import type { CurrencySummary } from '../../api/types';

/**
 * The one number that matters: what is still owed, at hero size, under a slim
 * track that shows how much of everything billed has come in. Billed, Paid and
 * Overdue sit underneath as one calm row, and `footer` holds the currency
 * switch when the business bills in more than one.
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
  const fillWidth = `${summary.billed > 0 ? Math.max(2, percent) : 0}%` as `${number}%`;

  return (
    <Card hero padded={false} watermark={false}>
      <View style={styles.body}>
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

        <View style={styles.progress}>
          <View style={[styles.track, { backgroundColor: colors.inverseBorder }]}>
            <View style={[styles.trackFill, { width: fillWidth, backgroundColor: colors.neon }]} />
          </View>
          <View style={styles.progressRow}>
            <Text
              style={[styles.progressText, { color: colors.inverseMuted }]}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.85}
            >
              {percent}% collected
            </Text>
            <Text
              style={[styles.progressText, { color: colors.inverseMuted }]}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.85}
            >
              of {formatMoney(summary.billed, summary.currency, language)}
            </Text>
          </View>
        </View>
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

      {footer ? <View style={styles.footer}>{footer}</View> : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  body: {
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.xl,
    paddingBottom: spacing.lg,
    gap: spacing.xs,
  },
  progress: {
    marginTop: spacing.md,
    gap: spacing.sm,
  },
  track: {
    height: 3,
    borderRadius: 3,
    overflow: 'hidden',
  },
  trackFill: {
    height: 3,
    borderRadius: 3,
  },
  progressRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  progressText: {
    ...typeScale.tiny,
    fontFamily: 'Inter_500Medium',
    letterSpacing: 0.1,
  },
  stats: {
    flexDirection: 'row',
    gap: spacing.lg,
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.lg,
  },
  footer: {
    paddingHorizontal: spacing.xl,
    paddingBottom: spacing.lg,
  },
});
