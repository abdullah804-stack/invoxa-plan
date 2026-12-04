import { can, formatMoney } from '@invoxa/shared';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { CurrencySummary, DocumentRecord, ReminderItem } from '../../src/api/types';
import {
  useCashFlow,
  useClients,
  useDocumentPages,
  useProfile,
  useReminders,
  useRunRecurring,
  useSalesByClient,
  useSummary,
} from '../../src/api/hooks';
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
import { NextActionCard, type NextAction } from '../../src/features/home/NextAction';
import { ThisMonth } from '../../src/features/home/ThisMonth';
import { AddFirstClient, TopClients, type TopClient } from '../../src/features/home/TopClients';
import { monthKeyOf, shiftMonthKey, shortDate } from '../../src/features/home/dates';
import { useMonthlyGoal } from '../../src/features/home/useMonthlyGoal';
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
 * One compact invoice row: who, which invoice and when, then the amount with
 * its status underneath. Every row puts the same things in the same columns, so
 * the amounts read down the page as one column.
 */
function RecentInvoiceRow({
  document,
  language,
  duplicate,
  onPress,
  onAddClient,
}: {
  document: DocumentRecord;
  language: string;
  /** A later draft with the same client and total as one above it. */
  duplicate: boolean;
  onPress: () => void;
  onAddClient: () => void;
}) {
  const { colors } = useTheme();
  const draft = document.status === 'draft';
  const meta = draft
    ? 'Draft · edit to send'
    : `${document.number ?? 'No number'} · ${
        document.dueDate ? `Due ${shortDate(document.dueDate)}` : 'No due date'
      }`;

  return (
    <PressableScale
      onPress={onPress}
      scaleTo={0.99}
      accessibilityRole="button"
      accessibilityLabel={`${document.clientName ?? 'No client'}, ${meta}, ${formatMoney(
        document.totals.total,
        document.currency,
        language,
      )}`}
      style={styles.row}
    >
      <Avatar name={document.clientName ?? 'No client'} size={34} />
      <View style={styles.rowCopy}>
        <View style={styles.rowNameLine}>
          <Text
            style={[
              styles.rowClient,
              { color: document.clientName ? colors.text : colors.textMuted },
            ]}
            numberOfLines={1}
          >
            {document.clientName ?? 'No client yet'}
          </Text>
          {document.clientName ? null : (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Add a client to this invoice"
              onPress={onAddClient}
              hitSlop={6}
              style={({ pressed }) => [
                styles.addChip,
                { borderColor: colors.border, opacity: pressed ? 0.6 : 1 },
              ]}
            >
              <Text style={[styles.addChipText, { color: colors.neonText }]}>Add client</Text>
            </Pressable>
          )}
        </View>
        <Text style={[styles.rowMeta, { color: colors.textMuted }]} numberOfLines={1}>
          {meta}
        </Text>
        {duplicate ? (
          <Text style={[styles.rowFlag, { color: colors.warning }]}>Possible duplicate</Text>
        ) : null}
      </View>
      <View style={styles.rowRight}>
        <Money
          amount={document.totals.total}
          currency={document.currency}
          size="sm"
          language={language}
          numberOfLines={1}
          style={styles.rowAmount}
        />
        <View style={styles.pillWrap}>
          <StatusPill status={document.shownStatus} />
        </View>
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
  const cashFlow = useCashFlow({});
  const sales = useSalesByClient({});
  const clients = useClients({ limit: 50 });
  const invoicePage = useDocumentPages({ docType: 'invoice', sort: 'newest', limit: 60 });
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

  const monthlyGoal = useMonthlyGoal(activeBusinessId, hero.currency);
  const goal = monthlyGoal.ready ? monthlyGoal.goal : null;

  const recent = useMemo(() => data?.recent ?? [], [data]);

  /** The most useful thing to do now, in the order the books need it. */
  const nextAction = useMemo<NextAction>(() => {
    const overdue = reminders.data?.overdue ?? [];
    // A currency filter here would let another currency's overdue invoice read
    // as "up to date", so the first overdue one picks the currency instead.
    const overdueCurrency = overdue[0]?.currency;
    const overdueInCurrency = overdue.filter((item) => item.currency === overdueCurrency);
    const amount = overdueInCurrency.reduce((sum, item) => sum + item.balance, 0);
    if (overdue[0] && amount > 0) {
      return {
        kind: 'overdue',
        item: overdue[0],
        count: overdueInCurrency.length,
        amount,
      };
    }

    const dueSoon = (reminders.data?.dueSoon ?? [])
      .filter((item) => item.daysUntilDue >= 0 && item.daysUntilDue <= 7)
      .sort((a, b) => a.daysUntilDue - b.daysUntilDue);
    if (dueSoon[0]) return { kind: 'due', item: dueSoon[0] };

    const drafts = counts?.draft ?? 0;
    if (drafts > 0) return { kind: 'drafts', count: drafts };

    return { kind: 'clear' };
  }, [reminders.data, counts]);

  /** Drafts that repeat an earlier draft's client and total, flagged, never deleted. */
  const duplicateIds = useMemo(() => {
    const seen = new Set<string>();
    const flagged = new Set<string>();
    for (const document of recent) {
      if (document.status !== 'draft' || !document.clientName) continue;
      const key = `${document.clientName}|${document.currency}|${document.totals.total}`;
      if (seen.has(key)) flagged.add(document.id);
      else seen.add(key);
    }
    return flagged;
  }, [recent]);

  /** This month's money, from the same report the Reports screen reads. */
  const cash = cashFlow.data?.currencies.find((entry) => entry.currency === hero.currency);
  const monthKey = data?.today ? monthKeyOf(data.today) : null;
  const collected = monthKey
    ? (cash?.months.find((entry) => entry.month === monthKey)?.collected ?? 0)
    : 0;
  const previous = monthKey
    ? (cash?.months.find((entry) => entry.month === shiftMonthKey(monthKey, -1))?.collected ?? 0)
    : 0;
  const averageDays = cash?.averageDaysToPay ?? null;
  const showAverage = (counts?.paid ?? 0) >= 3;

  const invoices = useMemo(
    () => invoicePage.data?.pages.flatMap((page) => page.documents) ?? [],
    [invoicePage.data],
  );
  const sentThisMonthDocs = useMemo(() => {
    if (!monthKey) return [];
    return invoices.filter(
      (document) =>
        document.issueDate &&
        monthKeyOf(document.issueDate) === monthKey &&
        document.status !== 'draft' &&
        document.status !== 'void',
    );
  }, [invoices, monthKey]);
  const sentThisMonth = sentThisMonthDocs.length;
  const sentCapped =
    invoicePage.hasNextPage === true &&
    invoices.length > 0 &&
    sentThisMonthDocs.length === invoices.length;

  /** Up to four clients by what they still owe, or by what they have paid. */
  const clientCards = useMemo<TopClient[]>(() => {
    const best = new Map<string, TopClient>();
    for (const row of sales.data?.rows ?? []) {
      if (!row.clientId) continue;
      const current = best.get(row.clientId);
      const preferred = row.currency === hero.currency;
      if (current && (!preferred || current.currency === hero.currency)) continue;
      best.set(row.clientId, {
        id: row.clientId,
        name: row.clientName,
        currency: row.currency,
        amount: row.outstanding > 0 ? row.outstanding : row.paid,
        kind: row.outstanding > 0 ? 'outstanding' : 'paid',
      });
    }
    return [...best.values()]
      .filter((client) => client.amount > 0)
      .sort((a, b) => b.amount - a.amount)
      .slice(0, 4);
  }, [sales.data, hero.currency]);
  const clientCount = clients.data?.clients.length ?? 0;

  const milestone =
    sentThisMonth >= 3
      ? `${sentThisMonth} invoices sent this month`
      : counts?.paid === 1
        ? 'First invoice paid'
        : null;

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

  const showThisMonth =
    cashFlow.isSuccess &&
    (collected > 0 || previous > 0 || sentThisMonth > 0 || (goal !== null && goal > 0));
  const showClientPrompt = clients.isSuccess && clientCount === 0;
  const showClientRow = clientCards.length >= 2;

  return (
    <Screen edges={['top', 'left', 'right']} glow>
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={summary.isRefetching || reminders.isRefetching || cashFlow.isRefetching}
            onRefresh={() => {
              void summary.refetch();
              void reminders.refetch();
              void cashFlow.refetch();
              void sales.refetch();
              void invoicePage.refetch();
            }}
            tintColor={colors.neon}
            colors={[colors.neon]}
          />
        }
      >
        <View>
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
          {milestone ? (
            <Text style={[styles.milestone, { color: colors.neonText }]} numberOfLines={1}>
              {milestone}
            </Text>
          ) : null}
        </View>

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

            {reminders.data ? (
              <Reveal delay={motion.stagger * 2}>
                <NextActionCard
                  action={nextAction}
                  language={language}
                  canRemind={canRemind}
                  comingUp={data?.dueSoon ?? []}
                  onOpen={(id) => router.push(`/document/${id}`)}
                  onRemind={askReminder}
                  onUnpaid={() => router.push('/invoices')}
                  onReview={() => router.push('/invoices')}
                />
              </Reveal>
            ) : null}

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
                  actionLabel={recent.length > 0 ? 'View all' : undefined}
                  onAction={recent.length > 0 ? () => router.push('/invoices') : undefined}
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
                          duplicate={duplicateIds.has(document.id)}
                          onPress={() => router.push(`/document/${document.id}`)}
                          onAddClient={() => router.push('/client/new')}
                        />
                      </View>
                    ))}
                    <View style={[styles.separator, { backgroundColor: colors.border }]} />
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="View all invoices"
                      onPress={() => router.push('/invoices')}
                      style={({ pressed }) => [styles.viewAll, pressed ? styles.pressed : null]}
                    >
                      <Text style={[styles.link, { color: colors.neonText }]}>
                        View all invoices
                      </Text>
                      <Ionicons name="arrow-forward" size={14} color={colors.neonText} />
                    </Pressable>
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

            {showThisMonth ? (
              <Reveal delay={motion.stagger * 5}>
                <View style={styles.section}>
                  <SectionHead title="This month" />
                  <ThisMonth
                    currency={hero.currency}
                    collected={collected}
                    previous={previous}
                    sentCount={sentThisMonth}
                    sentCapped={sentCapped}
                    averageDays={averageDays}
                    showAverage={showAverage}
                    goal={goal}
                    onSetGoal={monthlyGoal.save}
                    language={language}
                  />
                </View>
              </Reveal>
            ) : null}

            {showClientPrompt || showClientRow ? (
              <Reveal delay={motion.stagger * 6}>
                <View style={styles.section}>
                  <SectionHead
                    title="Top clients"
                    actionLabel="All clients"
                    onAction={() => router.push('/clients')}
                  />
                  {showClientRow ? (
                    <TopClients
                      clients={clientCards}
                      language={language}
                      onOpen={(id) => router.push(`/client/${id}`)}
                    />
                  ) : (
                    <AddFirstClient onPress={() => router.push('/client/new')} />
                  )}
                </View>
              </Reveal>
            ) : null}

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
    paddingBottom: spacing.xxl + spacing.md,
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
  milestone: {
    ...typeScale.small,
    marginTop: spacing.sm,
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
  listCard: {
    borderWidth: 1,
    borderRadius: radius.card,
    paddingHorizontal: spacing.lg,
    overflow: 'hidden',
  },
  separator: {
    height: StyleSheet.hairlineWidth,
  },
  row: {
    minHeight: 72,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.sm + 2,
  },
  rowCopy: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  rowNameLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    minHeight: 22,
  },
  rowClient: {
    ...typeScale.bodyStrong,
    flexShrink: 1,
  },
  addChip: {
    borderWidth: 1,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
  },
  addChipText: {
    ...typeScale.tiny,
    letterSpacing: 0.2,
  },
  rowMeta: {
    ...typeScale.tiny,
    fontFamily: 'Inter_400Regular',
    lineHeight: 16,
  },
  rowFlag: {
    ...typeScale.tiny,
    fontFamily: 'Inter_400Regular',
    letterSpacing: 0.2,
  },
  // A fixed right column is what makes every amount and pill line up.
  rowRight: {
    width: 108,
    alignItems: 'flex-end',
    justifyContent: 'center',
    gap: 4,
  },
  rowAmount: {
    textAlign: 'right',
  },
  pillWrap: {
    alignItems: 'flex-end',
  },
  viewAll: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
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
