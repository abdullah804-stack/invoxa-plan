import { can, formatDate, formatMoney } from '@invoxa/shared';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { CurrencySummary, DocumentRecord, ReminderItem } from '../../src/api/types';
import { useProfile, useReminders, useRunRecurring, useSummary } from '../../src/api/hooks';
import { useSession } from '../../src/auth/SessionProvider';
import { Avatar } from '../../src/components/Avatar';
import { Money } from '../../src/components/Money';
import { EmptyState, ErrorState } from '../../src/components/States';
import { PressableScale } from '../../src/components/PressableScale';
import { ReminderSheet } from '../../src/components/ReminderSheet';
import { Reveal } from '../../src/components/Reveal';
import { Screen } from '../../src/components/Screen';
import { SkeletonHome } from '../../src/components/Skeleton';
import { StatusPill } from '../../src/components/StatusPill';
import { HomeHeader } from '../../src/features/home/HomeHeader';
import { MoneyHero } from '../../src/features/home/MoneyHero';
import { errorMessage } from '../../src/lib/errors';
import { longDate } from '../../src/lib/labels';
import { fonts, motion, radius, spacing, typeScale } from '../../src/theme/tokens';
import { useTheme } from '../../src/theme/ThemeProvider';

type IconName = React.ComponentProps<typeof Ionicons>['name'];

type ReminderTarget = {
  id: string;
  clientName: string | null;
  number: string | null;
  amount: number;
  currency: string;
  dueDate: string | null;
  daysUntilDue: number;
};

type UtilityItem = {
  key: string;
  label: string;
  icon: IconName;
  onPress: () => void;
};

function greeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 18) return 'Good afternoon';
  return 'Good evening';
}

function daysPhrase(days: number): string {
  if (days < -1) return `${Math.abs(days)} days overdue`;
  if (days === -1) return '1 day overdue';
  if (days === 0) return 'Due today';
  if (days === 1) return 'Due tomorrow';
  return `Due in ${days} days`;
}

function emptyCurrency(currency: string): CurrencySummary {
  return { currency, billed: 0, paid: 0, outstanding: 0, overdue: 0 };
}

/** One section title with at most one quiet action on the right. */
function SectionHead({
  title,
  actionLabel,
  onAction,
}: {
  title: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  const { colors } = useTheme();

  return (
    <View style={styles.sectionHead}>
      <Text style={[styles.sectionTitle, { color: colors.text }]} numberOfLines={1}>
        {title}
      </Text>
      {actionLabel && onAction ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={actionLabel}
          onPress={onAction}
          hitSlop={10}
          style={({ pressed }) => (pressed ? styles.pressed : null)}
        >
          <Text style={[styles.link, { color: colors.neonText }]}>{actionLabel}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

/**
 * The single most urgent thing on the books, as a person rather than a row in
 * a report: the client, why it matters, what it is worth, and the one action
 * that moves it. Everything else waits behind "see more".
 */
function FocusCard({
  item,
  more,
  language,
  canRemind,
  onOpen,
  onRemind,
  onSeeAll,
}: {
  item: ReminderItem;
  more: number;
  language: string;
  canRemind: boolean;
  onOpen: () => void;
  onRemind: () => void;
  onSeeAll: () => void;
}) {
  const { colors } = useTheme();
  const overdue = item.daysUntilDue < 0;

  return (
    <View style={[styles.focus, { backgroundColor: colors.surface, borderColor: colors.border }]}>
      <View style={styles.focusHead}>
        <Text style={[typeScale.eyebrow, { color: colors.textMuted }]}>Needs a nudge</Text>
        <Text style={[styles.focusCount, { color: overdue ? colors.danger : colors.warning }]}>
          {overdue ? 'Overdue' : 'Due soon'}
        </Text>
      </View>

      <PressableScale onPress={onOpen} scaleTo={0.99} style={styles.focusMain}>
        <Avatar name={item.clientName ?? 'Client'} size={44} />
        <View style={styles.focusCopy}>
          <Text style={[styles.focusClient, { color: colors.text }]} numberOfLines={1}>
            {item.clientName ?? 'Client'}
          </Text>
          <Text style={[styles.focusMeta, { color: colors.textMuted }]} numberOfLines={1}>
            {item.number ?? 'Invoice'} ·{' '}
            <Text style={{ color: overdue ? colors.danger : colors.textMuted }}>
              {daysPhrase(item.daysUntilDue)}
            </Text>
          </Text>
        </View>
        <Money
          amount={item.balance}
          currency={item.currency}
          size="md"
          language={language}
          numberOfLines={1}
        />
      </PressableScale>

      <View style={[styles.focusActions, { borderTopColor: colors.border }]}>
        {canRemind ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Prepare a reminder for ${item.clientName ?? 'client'}`}
            onPress={onRemind}
            style={({ pressed }) => [
              styles.focusPrimary,
              { backgroundColor: colors.neon, opacity: pressed ? 0.85 : 1 },
            ]}
          >
            <Ionicons name="chatbubble-ellipses-outline" size={15} color={colors.onNeon} />
            <Text style={[styles.focusPrimaryText, { color: colors.onNeon }]}>Remind</Text>
          </Pressable>
        ) : null}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={
            more > 0 ? `See ${more} more unpaid invoices` : 'See all unpaid invoices'
          }
          onPress={onSeeAll}
          hitSlop={8}
          style={({ pressed }) => [styles.focusLink, pressed ? styles.pressed : null]}
        >
          <Text style={[styles.link, { color: colors.neonText }]} numberOfLines={1}>
            {more > 0 ? `${more} more unpaid` : 'All unpaid'}
          </Text>
          <Ionicons name="arrow-forward" size={13} color={colors.neonText} />
        </Pressable>
      </View>
    </View>
  );
}

function RecentInvoiceRow({
  document,
  language,
  onPress,
}: {
  document: DocumentRecord;
  language: string;
  onPress: () => void;
}) {
  const { colors } = useTheme();
  return (
    <PressableScale onPress={onPress} scaleTo={0.99} style={styles.recentRow}>
      <Avatar name={document.clientName ?? 'No client'} size={30} />
      <View style={styles.recentCopy}>
        <Text style={[styles.recentClient, { color: colors.text }]} numberOfLines={1}>
          {document.clientName ?? 'No client'}
        </Text>
        <Text style={[styles.recentMeta, { color: colors.textMuted }]} numberOfLines={1}>
          {document.number ?? 'Draft'}
          {document.dueDate ? ` · Due ${formatDate(document.dueDate)}` : ' · No due date'}
        </Text>
      </View>
      <View style={styles.recentRight}>
        <Text style={[styles.recentAmount, { color: colors.text }]} numberOfLines={1}>
          {formatMoney(document.totals.total, document.currency, language)}
        </Text>
        <StatusPill status={document.shownStatus} />
      </View>
    </PressableScale>
  );
}

/**
 * Home is the daily answer to three questions: where the money stands, what
 * needs me next, and what just happened. One number, one focus, one primary
 * action; the rest of the toolkit stays quiet and out of the way.
 */
export default function DashboardScreen() {
  const { colors } = useTheme();
  const router = useRouter();
  const { user, businesses, activeBusinessId, activeRole, setActiveBusiness } = useSession();
  const summary = useSummary();
  const reminders = useReminders();
  const profile = useProfile();
  const runRecurring = useRunRecurring();
  const ranRecurring = useRef(false);
  const [reminderTarget, setReminderTarget] = useState<ReminderTarget | null>(null);
  const [currencyCode, setCurrencyCode] = useState<string | null>(null);

  const canCreate = activeRole ? can(activeRole, 'drafts:create') : false;
  const canAi = activeRole ? can(activeRole, 'ai:use') : false;
  const canExpenses = activeRole ? can(activeRole, 'expenses:write') : false;
  const canProjects = activeRole ? can(activeRole, 'projects:read') : false;
  const canRemind = activeRole ? can(activeRole, 'reminders:send') : false;

  useEffect(() => {
    if (ranRecurring.current || !canCreate) return;
    ranRecurring.current = true;
    runRecurring.mutate(undefined, { onError: () => undefined });
  }, [canCreate, runRecurring]);

  const businessName =
    businesses.find((business) => business.id === activeBusinessId)?.name ?? 'Your business';
  const firstName = user?.name.split(' ')[0] ?? 'there';
  const language = profile.data?.business.language ?? 'en';
  const data = summary.data;
  const counts = data?.counts;
  const totalDocuments = counts ? Object.values(counts).reduce((sum, count) => sum + count, 0) : 0;
  const firstRun = Boolean(data) && totalDocuments === 0;
  const currencies = data?.currencies ?? [];
  const hero =
    currencies.find((entry) => entry.currency === currencyCode) ??
    currencies[0] ??
    emptyCurrency(profile.data?.business.currency ?? 'USD');

  const attentionItems = useMemo(
    () =>
      [...(reminders.data?.overdue ?? []), ...(reminders.data?.dueSoon ?? [])].sort(
        (a, b) => b.priority - a.priority,
      ),
    [reminders.data],
  );
  const focus = attentionItems[0];

  const askReminder = (item: ReminderItem) => {
    setReminderTarget({
      id: item.id,
      clientName: item.clientName,
      number: item.number,
      amount: item.balance,
      currency: item.currency,
      dueDate: item.dueDate,
      daysUntilDue: item.daysUntilDue,
    });
  };

  const utilities: UtilityItem[] = [
    ...(canExpenses
      ? [
          {
            key: 'expense',
            label: 'Add expense',
            icon: 'receipt-outline' as const,
            onPress: () => router.push('/expense/new'),
          },
        ]
      : []),
    ...(canProjects
      ? [
          {
            key: 'time',
            label: 'Track time',
            icon: 'timer-outline' as const,
            onPress: () => router.push('/time/new'),
          },
        ]
      : []),
  ];

  const recent = (data?.recent ?? []).slice(0, 4);
  const currencyFooter =
    currencies.length > 1 ? (
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.currencyRow}
        accessibilityLabel="Choose dashboard currency"
      >
        {currencies.map((entry) => {
          const selected = entry.currency === hero.currency;
          return (
            <PressableScale
              key={entry.currency}
              onPress={() => setCurrencyCode(entry.currency)}
              scaleTo={0.96}
              accessibilityRole="button"
              accessibilityState={{ selected }}
              accessibilityLabel={`Show ${entry.currency} totals`}
            >
              <View
                style={[
                  styles.currencyChip,
                  {
                    backgroundColor: selected ? colors.neon : 'transparent',
                    borderColor: selected ? colors.neon : colors.inverseBorder,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.currencyText,
                    { color: selected ? colors.onNeon : colors.inverseMuted },
                  ]}
                >
                  {entry.currency}
                </Text>
              </View>
            </PressableScale>
          );
        })}
      </ScrollView>
    ) : undefined;

  const openBusiness = () => {
    const next = businesses.find((business) => business.id !== activeBusinessId);
    if (next) setActiveBusiness(next.id);
    else router.push('/business');
  };

  return (
    <Screen edges={['top', 'left', 'right']} glow>
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={summary.isRefetching || reminders.isRefetching}
            onRefresh={() => {
              void summary.refetch();
              void reminders.refetch();
            }}
            tintColor={colors.neon}
            colors={[colors.neon]}
          />
        }
      >
        <HomeHeader
          greeting={`${greeting()},`}
          firstName={firstName}
          businessName={businessName}
          logoUri={profile.data?.logo?.dataUrl}
          dateLabel={longDate(data?.today)}
          onAvatarPress={openBusiness}
          onAsk={() => router.push('/ask')}
          canAsk={canAi}
        />

        {summary.isLoading ? (
          <SkeletonHome />
        ) : summary.isError ? (
          <ErrorState
            message={errorMessage(summary.error)}
            onRetry={() => {
              void summary.refetch();
              void reminders.refetch();
            }}
          />
        ) : (
          <>
            <Reveal delay={motion.stagger}>
              <View style={styles.section}>
                <SectionHead
                  title="Your money at a glance"
                  actionLabel="Reports"
                  onAction={() => router.push('/reports')}
                />
                <MoneyHero summary={hero} language={language} footer={currencyFooter} />
                {currencies.length > 1 ? (
                  <Text style={[styles.helper, { color: colors.textMuted }]}>
                    Each currency is shown separately. Invoxa never combines different currencies.
                  </Text>
                ) : null}
              </View>
            </Reveal>

            <Reveal delay={motion.stagger * 2}>
              {focus ? (
                <FocusCard
                  item={focus}
                  more={attentionItems.length - 1}
                  language={language}
                  canRemind={canRemind}
                  onOpen={() => router.push(`/document/${focus.id}`)}
                  onRemind={() => askReminder(focus)}
                  onSeeAll={() => router.push('/invoices?filter=unpaid')}
                />
              ) : (
                <View
                  style={[
                    styles.clearState,
                    { borderColor: colors.border, backgroundColor: colors.surface },
                  ]}
                >
                  <View style={[styles.clearIcon, { backgroundColor: colors.neonSoft }]}>
                    <Ionicons name="checkmark" size={18} color={colors.neonText} />
                  </View>
                  <View style={styles.clearCopy}>
                    <Text style={[styles.clearTitle, { color: colors.text }]}>
                      You're up to date
                    </Text>
                    <Text style={[styles.helper, { color: colors.textMuted }]}>
                      Nothing is overdue. Your next invoice will show up here.
                    </Text>
                  </View>
                </View>
              )}
            </Reveal>

            {(canCreate || canAi) && (
              <Reveal delay={motion.stagger * 3}>
                <View style={styles.section}>
                  <View style={styles.createRow}>
                    {canCreate ? (
                      <PressableScale
                        onPress={() => router.push('/document/new?docType=invoice')}
                        scaleTo={0.98}
                        accessibilityRole="button"
                        accessibilityLabel="New invoice"
                        style={styles.createPrimary}
                      >
                        <View style={[styles.primaryButton, { backgroundColor: colors.neon }]}>
                          <Ionicons name="add" size={19} color={colors.onNeon} />
                          <Text style={[styles.primaryText, { color: colors.onNeon }]}>
                            New invoice
                          </Text>
                        </View>
                      </PressableScale>
                    ) : null}
                    {canAi ? (
                      <PressableScale
                        onPress={() => router.push('/document/ai')}
                        scaleTo={0.98}
                        accessibilityRole="button"
                        accessibilityLabel="Describe an invoice"
                        style={styles.createSecondary}
                      >
                        <View
                          style={[
                            styles.secondaryButton,
                            { backgroundColor: colors.surface, borderColor: colors.border },
                          ]}
                        >
                          <Ionicons name="sparkles" size={17} color={colors.neonText} />
                          <Text style={[styles.secondaryText, { color: colors.text }]}>
                            Describe
                          </Text>
                        </View>
                      </PressableScale>
                    ) : null}
                  </View>

                  {utilities.length > 0 ? (
                    <View style={styles.utilityRow}>
                      {utilities.map((item, index) => (
                        <View key={item.key} style={styles.utilitySlot}>
                          {index > 0 ? (
                            <View
                              style={[styles.utilityDivider, { backgroundColor: colors.border }]}
                            />
                          ) : null}
                          <Pressable
                            accessibilityRole="button"
                            accessibilityLabel={item.label}
                            onPress={item.onPress}
                            hitSlop={6}
                            style={({ pressed }) => [
                              styles.utility,
                              pressed ? styles.pressed : null,
                            ]}
                          >
                            <Ionicons name={item.icon} size={15} color={colors.textMuted} />
                            <Text style={[styles.utilityText, { color: colors.textMuted }]}>
                              {item.label}
                            </Text>
                          </Pressable>
                        </View>
                      ))}
                    </View>
                  ) : null}
                </View>
              </Reveal>
            )}

            <Reveal delay={motion.stagger * 4}>
              <View style={styles.section}>
                <SectionHead
                  title="Recent invoices"
                  actionLabel="View all"
                  onAction={() => router.push('/invoices')}
                />
                {recent.length > 0 ? (
                  <View
                    style={[
                      styles.listCard,
                      { backgroundColor: colors.surface, borderColor: colors.border },
                    ]}
                  >
                    {recent.map((document, index) => (
                      <View key={document.id}>
                        {index > 0 ? (
                          <View style={[styles.separator, { backgroundColor: colors.border }]} />
                        ) : null}
                        <RecentInvoiceRow
                          document={document}
                          language={language}
                          onPress={() => router.push(`/document/${document.id}`)}
                        />
                      </View>
                    ))}
                  </View>
                ) : (
                  <EmptyState
                    title="Your first invoice starts here"
                    message="Create an invoice and it will appear here, alongside its payment status."
                    actionTitle={canCreate ? 'Create invoice' : undefined}
                    onAction={
                      canCreate ? () => router.push('/document/new?docType=invoice') : undefined
                    }
                    icon="document-text-outline"
                  />
                )}
              </View>
            </Reveal>

            {firstRun ? (
              <View style={[styles.firstRunNote, { backgroundColor: colors.neonSoft }]}>
                <Ionicons name="sparkles-outline" size={18} color={colors.neonText} />
                <Text style={[styles.firstRunText, { color: colors.text }]}>
                  Start with one invoice. Your dashboard will become more useful as you record work
                  and payments.
                </Text>
              </View>
            ) : null}
          </>
        )}
      </ScrollView>

      <ReminderSheet
        visible={reminderTarget !== null}
        onClose={() => setReminderTarget(null)}
        documentId={reminderTarget?.id ?? ''}
        clientName={reminderTarget?.clientName ?? null}
        number={reminderTarget?.number ?? null}
        amount={reminderTarget?.amount ?? 0}
        currency={reminderTarget?.currency ?? 'USD'}
        dueDate={reminderTarget?.dueDate ?? null}
        daysUntilDue={reminderTarget?.daysUntilDue ?? 0}
        businessName={profile.data?.business.name ?? businessName}
        language={profile.data?.business.language}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  // One page gutter: every card, section title and list sits inside it.
  content: {
    paddingTop: spacing.md,
    paddingBottom: spacing.xxl + spacing.xl,
    paddingHorizontal: spacing.gutter,
    gap: spacing.xl + spacing.xs,
  },
  section: {
    gap: spacing.md,
  },
  sectionHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
    minHeight: 26,
  },
  sectionTitle: {
    ...typeScale.section,
    flex: 1,
  },
  link: {
    ...typeScale.small,
  },
  pressed: {
    opacity: 0.6,
  },
  helper: {
    ...typeScale.small,
    lineHeight: 18,
  },
  currencyRow: {
    gap: spacing.sm,
  },
  currencyChip: {
    borderRadius: radius.pill,
    borderWidth: 1,
    paddingHorizontal: spacing.md,
    paddingVertical: 5,
  },
  currencyText: {
    ...typeScale.tiny,
    letterSpacing: 0.6,
  },
  focus: {
    borderWidth: 1,
    borderRadius: radius.card,
    overflow: 'hidden',
  },
  focusHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.lg,
  },
  focusCount: {
    ...typeScale.tiny,
    letterSpacing: 0.3,
  },
  focusMain: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
  },
  focusCopy: {
    flex: 1,
    gap: 2,
  },
  focusClient: {
    ...typeScale.section,
  },
  focusMeta: {
    ...typeScale.tiny,
    fontFamily: 'Inter_400Regular',
  },
  focusActions: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
  },
  focusPrimary: {
    minHeight: 36,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.lg,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
  },
  focusPrimaryText: {
    ...typeScale.small,
    fontFamily: fonts.bodySemibold,
  },
  focusLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    flexShrink: 1,
  },
  listCard: {
    borderWidth: 1,
    borderRadius: radius.card,
    paddingHorizontal: spacing.lg,
    overflow: 'hidden',
  },
  separator: {
    height: StyleSheet.hairlineWidth,
  },
  createRow: {
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: spacing.sm,
  },
  createPrimary: {
    flex: 3,
  },
  createSecondary: {
    flex: 2,
  },
  primaryButton: {
    height: 52,
    borderRadius: radius.input,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs + 2,
  },
  primaryText: {
    ...typeScale.bodyStrong,
    fontFamily: fonts.headingSemibold,
    fontSize: 15,
  },
  secondaryButton: {
    height: 52,
    borderRadius: radius.input,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs + 2,
  },
  secondaryText: {
    ...typeScale.small,
    fontFamily: fonts.bodySemibold,
  },
  utilityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.md,
    paddingTop: spacing.xs,
  },
  utilitySlot: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  utilityDivider: {
    width: StyleSheet.hairlineWidth,
    height: 14,
  },
  utility: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingVertical: spacing.xs,
  },
  utilityText: {
    ...typeScale.small,
    fontSize: 12,
  },
  recentRow: {
    minHeight: 74,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.md,
  },
  recentCopy: {
    flex: 1,
    gap: 3,
  },
  recentClient: {
    ...typeScale.bodyStrong,
  },
  recentMeta: {
    ...typeScale.tiny,
    fontFamily: 'Inter_400Regular',
  },
  recentRight: {
    alignItems: 'flex-end',
    justifyContent: 'center',
    gap: 5,
    flexShrink: 0,
  },
  recentAmount: {
    ...typeScale.bodyStrong,
    fontVariant: ['tabular-nums'],
  },
  clearState: {
    borderWidth: 1,
    borderRadius: radius.card,
    padding: spacing.lg,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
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
  clearTitle: {
    ...typeScale.bodyStrong,
  },
  firstRunNote: {
    borderRadius: radius.card,
    padding: spacing.lg,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  firstRunText: {
    ...typeScale.small,
    flex: 1,
  },
});
