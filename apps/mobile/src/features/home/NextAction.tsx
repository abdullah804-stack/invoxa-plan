import { formatMoney } from '@invoxa/shared';
import { Ionicons } from '@expo/vector-icons';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { DocumentRecord, ReminderItem } from '../../api/types';
import { Avatar } from '../../components/Avatar';
import { Money } from '../../components/Money';
import { PressableScale } from '../../components/PressableScale';
import { fonts, radius, spacing, typeScale } from '../../theme/tokens';
import { useTheme } from '../../theme/ThemeProvider';
import { daysPhrase, shortDate } from './dates';

/** The one thing most worth doing now, chosen in this order. */
export type NextAction =
  | { kind: 'overdue'; item: ReminderItem; count: number; amount: number }
  | { kind: 'due'; item: ReminderItem }
  | { kind: 'drafts'; count: number }
  | { kind: 'clear' };

/**
 * One card that answers "what should I do next?" with the least any of: an
 * overdue invoice, one falling due this week, unsent drafts, or nothing at all.
 * Only one action is offered, so the card never becomes a list.
 */
export function NextActionCard({
  action,
  language,
  canRemind,
  comingUp,
  onOpen,
  onRemind,
  onUnpaid,
  onReview,
}: {
  action: NextAction;
  language: string;
  canRemind: boolean;
  /** The next few due dates, straight from the summary. */
  comingUp: DocumentRecord[];
  onOpen: (id: string) => void;
  onRemind: (item: ReminderItem) => void;
  onUnpaid: () => void;
  onReview: () => void;
}) {
  const { colors } = useTheme();

  return (
    <View style={styles.host}>
      <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        <View style={styles.head}>
          <Text style={[typeScale.eyebrow, { color: colors.textMuted }]}>Next up</Text>
          {action.kind === 'overdue' ? (
            <Text style={[styles.headNote, { color: colors.danger }]}>Overdue</Text>
          ) : action.kind === 'due' ? (
            <Text style={[styles.headNote, { color: colors.warning }]}>Due soon</Text>
          ) : action.kind === 'drafts' ? (
            <Text style={[styles.headNote, { color: colors.textMuted }]}>Drafts</Text>
          ) : (
            <Text style={[styles.headNote, { color: colors.neonText }]}>All clear</Text>
          )}
        </View>

        {action.kind === 'clear' ? (
          <View style={styles.clear}>
            <View style={[styles.clearIcon, { backgroundColor: colors.neonSoft }]}>
              <Ionicons name="checkmark" size={17} color={colors.neonText} />
            </View>
            <View style={styles.clearCopy}>
              <Text style={[styles.title, { color: colors.text }]}>You're up to date</Text>
              <Text style={[styles.meta, { color: colors.textMuted }]}>
                Nothing is overdue. Your next invoice will show up here.
              </Text>
            </View>
          </View>
        ) : (
          <PressableScale
            onPress={action.kind === 'drafts' ? onReview : () => onOpen(action.item.id)}
            scaleTo={0.99}
            accessibilityRole="button"
            accessibilityLabel={
              action.kind === 'overdue'
                ? `Open the oldest overdue invoice`
                : action.kind === 'due'
                  ? `Open invoice ${action.item.number ?? ''}`.trim()
                  : `Review ${action.count} drafts`
            }
            style={styles.main}
          >
            {action.kind === 'drafts' ? (
              <View style={[styles.draftIcon, { backgroundColor: colors.surfaceMuted }]}>
                <Ionicons name="document-text-outline" size={19} color={colors.textMuted} />
              </View>
            ) : (
              <Avatar name={action.item.clientName ?? 'No client'} size={42} />
            )}

            <View style={styles.copy}>
              <Text style={[styles.title, { color: colors.text }]} numberOfLines={1}>
                {action.kind === 'overdue'
                  ? action.count === 1
                    ? '1 invoice overdue'
                    : `${action.count} invoices overdue`
                  : action.kind === 'due'
                    ? `${action.item.number ?? 'Invoice'} · ${daysPhrase(action.item.daysUntilDue)}`
                    : `${action.count} ${action.count === 1 ? 'draft' : 'drafts'} not sent yet`}
              </Text>
              <Text style={[styles.meta, { color: colors.textMuted }]} numberOfLines={1}>
                {action.kind === 'overdue'
                  ? `${action.item.clientName ?? 'No client'} · ${formatMoney(action.amount, action.item.currency, language)} outstanding`
                  : action.kind === 'due'
                    ? `${action.item.clientName ?? 'No client'} · ${formatMoney(action.item.balance, action.item.currency, language)}`
                    : 'Finish one and send it to get paid'}
              </Text>
            </View>

            {action.kind === 'due' ? (
              <Money
                amount={action.item.balance}
                currency={action.item.currency}
                size="sm"
                language={language}
                numberOfLines={1}
              />
            ) : null}
          </PressableScale>
        )}

        {action.kind !== 'clear' ? (
          <View style={[styles.actions, { borderTopColor: colors.border }]}>
            {action.kind === 'drafts' ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Review drafts"
                onPress={onReview}
                style={({ pressed }) => [
                  styles.primary,
                  { backgroundColor: colors.neon, opacity: pressed ? 0.85 : 1 },
                ]}
              >
                <Text style={[styles.primaryText, { color: colors.onNeon }]}>Review</Text>
              </Pressable>
            ) : canRemind ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={
                  action.kind === 'overdue'
                    ? 'Prepare a reminder for the oldest overdue invoice'
                    : 'Prepare a reminder'
                }
                onPress={() => onRemind(action.item)}
                style={({ pressed }) => [
                  styles.primary,
                  { backgroundColor: colors.neon, opacity: pressed ? 0.85 : 1 },
                ]}
              >
                <Ionicons name="chatbubble-ellipses-outline" size={15} color={colors.onNeon} />
                <Text style={[styles.primaryText, { color: colors.onNeon }]}>
                  {action.kind === 'overdue' ? 'Send reminder' : 'Remind'}
                </Text>
              </Pressable>
            ) : null}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="See all unpaid invoices"
              onPress={onUnpaid}
              hitSlop={8}
              style={({ pressed }) => [styles.link, pressed ? styles.pressed : null]}
            >
              <Text style={[styles.linkText, { color: colors.neonText }]} numberOfLines={1}>
                All unpaid
              </Text>
              <Ionicons name="arrow-forward" size={13} color={colors.neonText} />
            </Pressable>
          </View>
        ) : null}
      </View>

      {comingUp.length > 0 ? (
        <View style={styles.comingUp}>
          <Text style={[typeScale.tiny, styles.comingUpLabel, { color: colors.textMuted }]}>
            Coming up
          </Text>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.chipRow}
            accessibilityLabel="Next invoices due"
          >
            {comingUp.map((document) => (
              <PressableScale
                key={document.id}
                onPress={() => onOpen(document.id)}
                scaleTo={0.97}
                accessibilityRole="button"
                accessibilityLabel={`Invoice ${document.number ?? ''} due ${shortDate(document.dueDate)}`}
              >
                <View
                  style={[
                    styles.chip,
                    { backgroundColor: colors.surface, borderColor: colors.border },
                  ]}
                >
                  <Text style={[styles.chipDate, { color: colors.text }]}>
                    {shortDate(document.dueDate)}
                  </Text>
                  <Text style={[styles.chipMeta, { color: colors.textMuted }]} numberOfLines={1}>
                    {document.number ?? 'Invoice'}
                  </Text>
                </View>
              </PressableScale>
            ))}
          </ScrollView>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  host: {
    gap: spacing.md,
  },
  card: {
    borderWidth: 1,
    borderRadius: radius.card,
    overflow: 'hidden',
  },
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.lg,
  },
  headNote: {
    ...typeScale.tiny,
    letterSpacing: 0.3,
  },
  main: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
  },
  copy: {
    flex: 1,
    minWidth: 0,
    gap: 3,
  },
  title: {
    ...typeScale.bodyStrong,
  },
  meta: {
    ...typeScale.tiny,
    fontFamily: 'Inter_400Regular',
    lineHeight: 16,
  },
  draftIcon: {
    width: 42,
    height: 42,
    borderRadius: radius.input,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
  },
  primary: {
    minHeight: 36,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.lg,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
  },
  primaryText: {
    ...typeScale.small,
    fontFamily: fonts.bodySemibold,
  },
  link: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    flexShrink: 1,
  },
  linkText: {
    ...typeScale.small,
  },
  pressed: {
    opacity: 0.6,
  },
  clear: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    paddingBottom: spacing.lg,
  },
  clearIcon: {
    width: 36,
    height: 36,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  clearCopy: {
    flex: 1,
    gap: 3,
  },
  comingUp: {
    gap: spacing.sm,
  },
  comingUpLabel: {
    letterSpacing: 0.3,
  },
  chipRow: {
    gap: spacing.sm,
    paddingRight: spacing.gutter,
  },
  chip: {
    borderWidth: 1,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    maxWidth: 190,
  },
  chipDate: {
    ...typeScale.tiny,
  },
  chipMeta: {
    ...typeScale.tiny,
    fontFamily: 'Inter_400Regular',
    flexShrink: 1,
  },
});
