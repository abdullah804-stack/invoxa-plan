import { currencyExponent, formatMoney } from '@invoxa/shared';
import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Money } from '../../components/Money';
import { fonts, radius, spacing, typeScale } from '../../theme/tokens';
import { useTheme } from '../../theme/ThemeProvider';
import { isMonthPartlyThrough } from './dates';

/**
 * The month in three real numbers: money collected against last month, how many
 * invoices went out and how long clients take to pay. The collection goal is
 * the user's own target, kept on this phone.
 */
export function ThisMonth({
  currency,
  collected,
  previous,
  sentCount,
  averageDays,
  showAverage,
  goal,
  onSetGoal,
  language,
  today,
}: {
  currency: string;
  /** Minor units collected so far this month. */
  collected: number;
  /** Minor units collected in the whole of last month. */
  previous: number;
  sentCount: number;
  averageDays: number | null;
  /** Averages are only shown once enough invoices have been settled. */
  showAverage: boolean;
  goal: number | null;
  onSetGoal: (amount: number | null) => void;
  language: string;
  /** The server's today, used to tell a partial month from a finished one. */
  today?: string | null;
}) {
  const { colors } = useTheme();
  const [editing, setEditing] = useState(false);
  const exponent = currencyExponent(currency);
  const [draft, setDraft] = useState('');

  const delta = previous > 0 ? Math.round(((collected - previous) / previous) * 100) : null;
  const up = (delta ?? 0) >= 0;
  // A month that is still running has not failed to reach last month's total;
  // it simply has more days left, so a fall reads as "so far", not a decline.
  const partialMonth = today ? isMonthPartlyThrough(today) : false;
  const showSoFar = delta !== null && delta < 0 && partialMonth;
  const progress = goal && goal > 0 ? Math.min(1, collected / goal) : 0;

  const startEditing = () => {
    setDraft(goal ? String(goal / 10 ** exponent) : '');
    setEditing(true);
  };

  const commit = () => {
    const value = Number(draft.replace(/[^0-9.]/g, ''));
    if (!Number.isFinite(value) || value <= 0) {
      onSetGoal(null);
    } else {
      onSetGoal(Math.round(value * 10 ** exponent));
    }
    setEditing(false);
  };

  return (
    <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
      <View style={styles.top}>
        <View style={styles.topCopy}>
          <Text style={[typeScale.tiny, styles.label, { color: colors.textMuted }]}>
            Paid this month
          </Text>
          <Money
            amount={collected}
            currency={currency}
            size="lg"
            language={language}
            numberOfLines={1}
          />
        </View>
        {delta !== null ? (
          <View
            style={[
              styles.delta,
              { backgroundColor: up && !showSoFar ? colors.neonSoft : colors.surfaceMuted },
            ]}
          >
            {showSoFar ? (
              <Text style={[styles.deltaText, { color: colors.textMuted }]}>so far</Text>
            ) : (
              <>
                <Ionicons
                  name={up ? 'arrow-up' : 'arrow-down'}
                  size={12}
                  color={up ? colors.neonText : colors.textMuted}
                />
                <Text
                  style={[styles.deltaText, { color: up ? colors.neonText : colors.textMuted }]}
                >
                  {Math.abs(delta)}%
                </Text>
              </>
            )}
          </View>
        ) : null}
      </View>

      <Text style={[typeScale.tiny, styles.caption, { color: colors.textMuted }]}>
        {delta === null
          ? previous > 0
            ? 'Nothing collected last month to compare'
            : 'Your first month of payments'
          : `vs ${formatMoney(previous, currency, language)} last month`}
      </Text>

      <View style={[styles.divider, { backgroundColor: colors.border }]} />

      <View style={styles.stats}>
        <View style={styles.stat}>
          <Text style={[styles.statValue, { color: colors.text }]}>{sentCount}</Text>
          <Text style={[typeScale.tiny, styles.statLabel, { color: colors.textMuted }]}>
            Invoices sent
          </Text>
        </View>
        {showAverage && averageDays !== null ? (
          <>
            <View style={[styles.statRule, { backgroundColor: colors.border }]} />
            <View style={styles.stat}>
              <Text style={[styles.statValue, { color: colors.text }]}>{averageDays}d</Text>
              <Text style={[typeScale.tiny, styles.statLabel, { color: colors.textMuted }]}>
                Avg. to get paid
              </Text>
            </View>
          </>
        ) : null}
      </View>

      {goal && goal > 0 ? (
        <View style={styles.goal}>
          <View style={styles.goalHead}>
            <Text style={[typeScale.tiny, styles.label, { color: colors.textMuted }]}>
              Monthly goal
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Change monthly goal"
              onPress={startEditing}
              hitSlop={8}
            >
              <Text style={[styles.goalValue, { color: colors.textMuted }]}>
                {formatMoney(collected, currency, language)} of{' '}
                {formatMoney(goal, currency, language)}
              </Text>
            </Pressable>
          </View>
          <View style={[styles.track, { backgroundColor: colors.surfaceMuted }]}>
            <View
              style={[
                styles.fill,
                {
                  width: `${Math.round(progress * 100)}%`,
                  backgroundColor: colors.neon,
                },
              ]}
            />
          </View>
          {progress >= 1 ? (
            <Text style={[typeScale.tiny, { color: colors.neonText }]}>Goal reached</Text>
          ) : null}
        </View>
      ) : editing ? null : (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Set a monthly goal"
          onPress={startEditing}
          style={({ pressed }) => [
            styles.prompt,
            { borderColor: colors.border, opacity: pressed ? 0.7 : 1 },
          ]}
        >
          <Ionicons name="flag-outline" size={13} color={colors.neonText} />
          <Text style={[typeScale.small, { color: colors.neonText }]}>Set a monthly goal</Text>
        </Pressable>
      )}

      {editing ? (
        <View style={[styles.editor, { borderTopColor: colors.border }]}>
          <TextInput
            value={draft}
            onChangeText={setDraft}
            onSubmitEditing={commit}
            keyboardType="decimal-pad"
            placeholder={`Goal in ${currency}`}
            placeholderTextColor={colors.textMuted}
            autoFocus
            accessibilityLabel={`Monthly goal in ${currency}`}
            style={[
              styles.input,
              {
                color: colors.text,
                borderColor: colors.border,
                backgroundColor: colors.surfaceMuted,
              },
            ]}
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Save monthly goal"
            onPress={commit}
            style={({ pressed }) => [
              styles.save,
              { backgroundColor: colors.neon, opacity: pressed ? 0.85 : 1 },
            ]}
          >
            <Text style={[styles.saveText, { color: colors.onNeon }]}>Save</Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderWidth: 1,
    borderRadius: radius.card,
    padding: spacing.lg,
    gap: spacing.xs,
  },
  top: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  topCopy: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  label: {
    letterSpacing: 0.3,
  },
  delta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.sm,
    paddingVertical: 4,
    marginTop: 2,
  },
  deltaText: {
    ...typeScale.tiny,
  },
  caption: {
    fontFamily: 'Inter_400Regular',
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    marginVertical: spacing.md,
  },
  stats: {
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: spacing.lg,
  },
  stat: {
    flex: 1,
    gap: 2,
  },
  statRule: {
    width: StyleSheet.hairlineWidth,
  },
  statValue: {
    ...typeScale.section,
    fontSize: 20,
    fontVariant: ['tabular-nums'],
  },
  statLabel: {
    fontFamily: 'Inter_400Regular',
    letterSpacing: 0.2,
  },
  goal: {
    gap: spacing.sm,
    marginTop: spacing.md,
  },
  goalHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  goalValue: {
    ...typeScale.tiny,
    fontFamily: 'Inter_400Regular',
  },
  track: {
    height: 3,
    borderRadius: radius.pill,
    overflow: 'hidden',
  },
  fill: {
    height: 3,
    borderRadius: radius.pill,
  },
  prompt: {
    marginTop: spacing.md,
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderWidth: 1,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
  },
  editor: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
    marginTop: spacing.md,
    paddingTop: spacing.md,
  },
  input: {
    flex: 1,
    minHeight: 40,
    borderWidth: 1,
    borderRadius: radius.input,
    paddingHorizontal: spacing.md,
    fontFamily: fonts.body,
    fontSize: 15,
  },
  save: {
    minHeight: 40,
    borderRadius: radius.input,
    paddingHorizontal: spacing.lg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  saveText: {
    ...typeScale.small,
    fontFamily: fonts.bodySemibold,
  },
});
