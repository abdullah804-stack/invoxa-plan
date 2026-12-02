import { can, formatDate, formatMoney } from '@invoxa/shared';
import { useRouter } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { EmptyState, ErrorState } from '../../src/components/States';
import { PressableScale } from '../../src/components/PressableScale';
import { ReminderSheet } from '../../src/components/ReminderSheet';
import { Reveal } from '../../src/components/Reveal';
import { Screen } from '../../src/components/Screen';
import { SkeletonHome } from '../../src/components/Skeleton';
import { Carousel } from '../../src/features/home/Carousel';
import { DueRecent } from '../../src/features/home/DueRecent';
import { FeatureDeck, type DeckItem, type DeckPage } from '../../src/features/home/FeatureDeck';
import { HomeHeader } from '../../src/features/home/HomeHeader';
import { MoneyHero } from '../../src/features/home/MoneyHero';
import { NextActions, type NextActionItem } from '../../src/features/home/NextActions';
import { QuickActions, type QuickAction } from '../../src/features/home/QuickActions';
import { WeekPage } from '../../src/features/home/WeekPage';
import {
  useActivityPages,
  useClients,
  useExpenses,
  useProfile,
  useProjects,
  useRecurringSchedules,
  useReminders,
  useRunRecurring,
  useSummary,
  useTeam,
  useTimer,
} from '../../src/api/hooks';
import { useWeekDigest } from '../../src/api/week';
import { useSession } from '../../src/auth/SessionProvider';
import { errorMessage } from '../../src/lib/errors';
import { longDate } from '../../src/lib/labels';
import { motion, radius, spacing, typeScale } from '../../src/theme/tokens';
import { useTheme } from '../../src/theme/ThemeProvider';
import type { CurrencySummary, DocumentRecord, ReminderItem } from '../../src/api/types';

function greeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 18) return 'Good afternoon';
  return 'Good evening';
}

/** "12 days late", "Due tomorrow", "in 5 days": short enough for one line. */
function daysPhrase(days: number): string {
  if (days < -1) return `${Math.abs(days)} days late`;
  if (days === -1) return '1 day late';
  if (days === 0) return 'due today';
  if (days === 1) return 'due tomorrow';
  return `due in ${days} days`;
}

/** "3h ago", for the activity tile: enough to know if something is new. */
function timeAgo(iso: string | null): string {
  if (!iso) return 'Just now';
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return 'Recently';
  const minutes = Math.max(0, Math.round((Date.now() - then) / 60_000));
  if (minutes < 1) return 'Just now';
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.round(hours / 24);
  return days === 1 ? 'Yesterday' : `${days}d ago`;
}

/** Split a theme's tiles into pages of four, so a deck card never overflows. */
function chunk<T>(items: T[], size: number): T[][] {
  const pages: T[][] = [];
  for (let index = 0; index < items.length; index += size) {
    pages.push(items.slice(index, index + size));
  }
  return pages;
}

type ReminderTarget = {
  id: string;
  clientName: string | null;
  number: string | null;
  amount: number;
  currency: string;
  dueDate: string | null;
  daysUntilDue: number;
};

/**
 * Money collected in each of the last six weeks, built from the payments on
 * the documents the summary already returns. It is a shape, not a ledger: the
 * server does not expose a monthly collection series yet.
 */
function weeklyCollected(recent: DocumentRecord[], todayIso: string, currency: string): number[] {
  const weeks = 6;
  const values = Array.from({ length: weeks }, () => 0);
  const today = new Date(`${todayIso}T00:00:00Z`).getTime();
  if (Number.isNaN(today)) return values;

  for (const document of recent) {
    if (document.currency !== currency) continue;
    for (const payment of document.payments) {
      const paidAt = payment.paidAt?.slice(0, 10);
      if (!paidAt) continue;
      const paid = new Date(`${paidAt}T00:00:00Z`).getTime();
      if (Number.isNaN(paid)) continue;
      const days = Math.floor((today - paid) / 86_400_000);
      if (days < 0) continue;
      const index = weeks - 1 - Math.floor(days / 7);
      if (index >= 0 && index < weeks) values[index] = (values[index] ?? 0) + payment.amount;
    }
  }
  return values;
}

function emptyCurrency(currency: string): CurrencySummary {
  return { currency, billed: 0, paid: 0, outstanding: 0, overdue: 0 };
}

/**
 * Home: the whole app at a glance, in about one and a quarter screens. Six
 * blocks, and every block that holds more than one thing swipes sideways, so
 * there is no long vertical run of features anywhere on the page.
 */
export default function DashboardScreen() {
  const { colors } = useTheme();
  const router = useRouter();
  const { user, businesses, activeBusinessId, activeRole, setActiveBusiness } = useSession();
  const summary = useSummary();
  const reminders = useReminders();
  const profile = useProfile();
  const week = useWeekDigest();
  const runRecurring = useRunRecurring();
  const ranRecurring = useRef(false);
  const [reminderTarget, setReminderTarget] = useState<ReminderTarget | null>(null);
  const [currencyCode, setCurrencyCode] = useState<string | null>(null);

  const canCreate = activeRole ? can(activeRole, 'drafts:create') : false;
  const canAi = activeRole ? can(activeRole, 'ai:use') : false;
  const canExpenses = activeRole ? can(activeRole, 'expenses:write') : false;
  const canProjects = activeRole ? can(activeRole, 'projects:read') : false;
  const canMembers = activeRole ? can(activeRole, 'members:read') : false;
  const canActivity = activeRole ? can(activeRole, 'activity:read') : false;
  const canRemind = activeRole ? can(activeRole, 'reminders:send') : false;
  const canRepeat = activeRole ? can(activeRole, 'drafts:create') : false;
  const canBackup = activeRole ? can(activeRole, 'backup:export') : false;

  const timer = useTimer();
  const projects = useProjects({ status: 'active' });
  const expenses = useExpenses();
  const recurring = useRecurringSchedules();
  const team = useTeam();
  const activity = useActivityPages(canActivity);
  const clients = useClients({ limit: 100 });

  useEffect(() => {
    if (ranRecurring.current || !canCreate) return;
    ranRecurring.current = true;
    // Idempotent: called on app open, as docs/limits.md requires.
    runRecurring.mutate(undefined, { onError: () => undefined });
  }, [canCreate]);

  const businessName =
    businesses.find((business) => business.id === activeBusinessId)?.name ?? 'Your business';
  const firstName = user?.name.split(' ')[0] ?? 'there';
  const language = profile.data?.business.language ?? 'en';
  const data = summary.data;
  const counts = data?.counts;
  const totalDocuments = data
    ? Object.values(data.counts).reduce((sum, count) => sum + count, 0)
    : 0;
  const firstRun = Boolean(data) && totalDocuments === 0;

  const currencies = data?.currencies ?? [];
  const hero =
    currencies.find((entry) => entry.currency === currencyCode) ??
    currencies[0] ??
    emptyCurrency(profile.data?.business.currency ?? 'USD');
  const weekly = useMemo(
    () => weeklyCollected(data?.recent ?? [], data?.today ?? '', hero.currency),
    [data?.recent, data?.today, hero.currency],
  );

  const chase: ReminderItem[] = useMemo(() => {
    if (!reminders.data) return [];
    return [...reminders.data.overdue, ...reminders.data.dueSoon]
      .sort((a, b) => b.priority - a.priority)
      .slice(0, 3);
  }, [reminders.data]);

  const nextPayment: ReminderItem | null = useMemo(() => {
    const next = chase[0];
    if (next) return next;
    const dueSoon = data?.dueSoon?.[0];
    if (!dueSoon || !dueSoon.dueDate || !data?.today) return null;
    const days = Math.round(
      (new Date(`${dueSoon.dueDate}T00:00:00Z`).getTime() -
        new Date(`${data.today}T00:00:00Z`).getTime()) /
        86_400_000,
    );
    return {
      id: dueSoon.id,
      number: dueSoon.number,
      clientName: dueSoon.clientName,
      dueDate: dueSoon.dueDate,
      currency: dueSoon.currency,
      balance: dueSoon.totals.balance,
      total: dueSoon.totals.total,
      daysUntilDue: days,
      lateRisk: 'unknown',
      priority: 0,
    };
  }, [chase, data?.dueSoon, data?.today]);

  const askReminder = (item: ReminderItem) =>
    setReminderTarget({
      id: item.id,
      clientName: item.clientName,
      number: item.number,
      amount: item.balance,
      currency: item.currency,
      dueDate: item.dueDate,
      daysUntilDue: item.daysUntilDue,
    });

  const smart = useMemo(() => {
    if (firstRun) {
      return {
        message: `Welcome, ${firstName}. Tell me what you did and I will write your first invoice.`,
        actionLabel: canAi ? 'Describe it' : 'New invoice',
        onAction: () => router.push(canAi ? '/document/ai' : '/document/new?docType=invoice'),
      };
    }
    if (nextPayment) {
      const name = nextPayment.clientName ?? 'A client';
      const amount = formatMoney(nextPayment.balance, nextPayment.currency, language);
      const late = nextPayment.daysUntilDue < 0;
      return {
        message: `${name}'s ${amount} is ${daysPhrase(nextPayment.daysUntilDue)}.${
          late ? ' A nudge usually gets it moving.' : ''
        }`,
        actionLabel: 'Send reminder',
        onAction: () => {
          if (canRemind) askReminder(nextPayment);
          else router.push(`/document/${nextPayment.id}`);
        },
      };
    }
    if (hero.outstanding > 0) {
      return {
        message: `${formatMoney(hero.outstanding, hero.currency, language)} is still to collect. Nothing overdue. Nice.`,
        actionLabel: 'Invoices',
        onAction: () => router.push('/invoices'),
      };
    }
    return {
      message: 'Everything is paid. That is a good week.',
      actionLabel: 'Reports',
      onAction: () => router.push('/reports'),
    };
  }, [
    canAi,
    canRemind,
    firstRun,
    firstName,
    hero.currency,
    hero.outstanding,
    language,
    nextPayment,
  ]);

  const nextItems: NextActionItem[] = [
    {
      key: 'smart',
      message: smart.message,
      actionLabel: smart.actionLabel,
      onAction: smart.onAction,
      onPress: smart.onAction,
    },
    ...chase.map((item) => ({
      key: item.id,
      message: `${item.clientName ?? 'A client'} · ${daysPhrase(item.daysUntilDue)}`,
      amount: formatMoney(item.balance, item.currency, language),
      actionLabel: canRemind ? 'Send reminder' : 'Open',
      onAction: canRemind ? () => askReminder(item) : () => router.push(`/document/${item.id}`),
      onPress: () => router.push(`/document/${item.id}`),
    })),
  ];

  const quickActions: QuickAction[] = [
    ...(canCreate
      ? [
          {
            key: 'invoice',
            icon: 'add' as const,
            label: 'New invoice',
            hint: 'Write one line by line, or from a project',
            onPress: () => router.push('/document/new?docType=invoice'),
          },
        ]
      : []),
    ...(canAi
      ? [
          {
            key: 'describe',
            icon: 'sparkles-outline' as const,
            label: 'Describe it',
            hint: 'One sentence becomes an invoice',
            onPress: () => router.push('/document/ai'),
          },
        ]
      : []),
    ...(canCreate
      ? [
          {
            key: 'estimate',
            icon: 'document-outline' as const,
            label: 'Estimate',
            hint: 'A quote you can turn into an invoice later',
            onPress: () => router.push('/document/new?docType=estimate'),
          },
        ]
      : []),
    ...(canExpenses
      ? [
          {
            key: 'expense',
            icon: 'receipt-outline' as const,
            label: 'Expense',
            hint: 'Log what you spent, billable or not',
            onPress: () => router.push('/expense/new'),
          },
        ]
      : []),
    ...(canExpenses && canAi
      ? [
          {
            key: 'scan',
            icon: 'scan-outline' as const,
            label: 'Scan receipt',
            hint: 'The expense form opens with the receipt scanner',
            onPress: () => router.push('/expense/new'),
          },
        ]
      : []),
    ...(canCreate
      ? [
          {
            key: 'payment',
            icon: 'cash-outline' as const,
            label: 'Record payment',
            hint: 'Mark money as received on an invoice',
            onPress: () => router.push('/invoices'),
          },
        ]
      : []),
    ...(canProjects
      ? [
          {
            key: 'timer',
            icon: 'timer-outline' as const,
            label: 'Start timer',
            hint: 'Track time against a project',
            onPress: () => router.push('/time/new'),
          },
        ]
      : []),
    ...(canCreate
      ? [
          {
            key: 'client',
            icon: 'person-add-outline' as const,
            label: 'New client',
            hint: 'Save someone you bill often',
            onPress: () => router.push('/client/new'),
          },
        ]
      : []),
    ...(canRepeat
      ? [
          {
            key: 'repeat',
            icon: 'copy-outline' as const,
            label: 'Repeat',
            hint: 'Same lines and your usual prices, as a new draft',
            onPress: () => router.push('/quick'),
          },
        ]
      : []),
  ];

  const monthExpenses =
    expenses.data?.month.totals.find((entry) => entry.currency === hero.currency) ??
    expenses.data?.month.totals[0];
  const nextSchedule = recurring.data?.schedules
    ?.filter((schedule) => schedule.active)
    .sort((a, b) => a.nextRunAt.localeCompare(b.nextRunAt))[0];
  const lastActivity = activity.data?.pages[0]?.entries[0];
  const runningTimer = timer.data?.timer ?? null;

  const moneyTiles: DeckItem[] = [
    {
      key: 'invoices',
      icon: 'document-text-outline',
      title: 'Invoices',
      value: counts ? String(counts.draft + counts.sent + counts.overdue + counts.paid) : '—',
      hint: counts ? `${counts.sent + counts.overdue + counts.draft} unpaid` : 'All of them',
      badge: counts && counts.overdue > 0 ? String(counts.overdue) : undefined,
      onPress: () => router.push('/invoices'),
    },
    {
      key: 'reminders',
      icon: 'notifications-outline',
      title: 'Reminders',
      value: reminders.data
        ? String(reminders.data.counts.dueSoon + reminders.data.counts.overdue)
        : '—',
      hint: 'Due this week',
      badge: reminders.data && reminders.data.counts.overdue > 0 ? 'late' : undefined,
      onPress: () => router.push('/invoices?filter=unpaid'),
    },
    {
      key: 'expenses',
      icon: 'wallet-outline',
      title: 'Expenses',
      value: monthExpenses
        ? formatMoney(monthExpenses.amount, monthExpenses.currency, language)
        : '—',
      hint: 'This month',
      onPress: () => router.push('/expenses'),
    },
    {
      key: 'reports',
      icon: 'stats-chart-outline',
      title: 'Reports',
      value: formatMoney(hero.paid, hero.currency, language),
      hint: 'Collected',
      onPress: () => router.push('/reports'),
    },
    ...(canRepeat
      ? [
          {
            key: 'recurring',
            icon: 'repeat-outline' as const,
            title: 'Recurring',
            value: nextSchedule ? formatDate(nextSchedule.nextRunAt.slice(0, 10)) : 'None',
            hint: 'Next run',
            onPress: () => router.push('/recurring'),
          },
        ]
      : []),
  ];

  const peopleTiles: DeckItem[] = [
    {
      key: 'clients',
      icon: 'people-outline',
      title: 'Clients',
      value: clients.data ? String(clients.data.clients.length) : '—',
      hint: 'People you bill',
      onPress: () => router.push('/clients'),
    },
    ...(canMembers
      ? [
          {
            key: 'team',
            icon: 'people-circle-outline' as const,
            title: 'Team',
            value: team.data ? String(team.data.members.length) : '—',
            hint: 'People with access',
            onPress: () => router.push('/business/team'),
          },
        ]
      : []),
    ...(canActivity
      ? [
          {
            key: 'activity',
            icon: 'pulse-outline' as const,
            title: 'Activity',
            value: lastActivity ? timeAgo(lastActivity.createdAt) : 'None yet',
            hint: 'Last change',
            onPress: () => router.push('/activity'),
          },
        ]
      : []),
  ];

  const smartTiles: DeckItem[] = [
    ...(canAi
      ? [
          {
            key: 'ask',
            icon: 'chatbubbles-outline' as const,
            title: 'Ask your books',
            value: 'Ask',
            hint: 'Who owes me?',
            onPress: () => router.push('/ask'),
          },
        ]
      : []),
    ...(canAi
      ? [
          {
            key: 'write',
            icon: 'create-outline' as const,
            title: 'Write for me',
            value: 'Draft',
            hint: 'Scopes and notes',
            onPress: () => router.push('/write'),
          },
        ]
      : []),
    ...(canAi
      ? [
          {
            key: 'describe',
            icon: 'sparkles-outline' as const,
            title: 'Describe it',
            value: 'Draft',
            hint: 'One sentence',
            onPress: () => router.push('/document/ai'),
          },
        ]
      : []),
    ...(canAi && canExpenses
      ? [
          {
            key: 'scan',
            icon: 'scan-outline' as const,
            title: 'Scan receipt',
            value: 'Scan',
            hint: 'Into an expense',
            onPress: () => router.push('/expense/new'),
          },
        ]
      : []),
  ];

  const dataTiles: DeckItem[] = [
    {
      key: 'work',
      icon: 'briefcase-outline',
      title: 'Work',
      value: runningTimer
        ? `${Math.max(1, Math.round(runningTimer.elapsedMinutes / 60))}h running`
        : projects.data
          ? `${projects.data.projects.length} active`
          : '—',
      hint: runningTimer ? runningTimer.projectName : 'Projects and time',
      badge: runningTimer ? 'live' : undefined,
      onPress: () => router.push('/work'),
    },
    ...(canBackup
      ? [
          {
            key: 'backup',
            icon: 'cloud-upload-outline' as const,
            title: 'Backup',
            value: 'Export',
            hint: 'A copy you own',
            onPress: () => router.push('/backup'),
          },
        ]
      : []),
    {
      key: 'business',
      icon: 'business-outline',
      title: 'Business',
      value: businessName,
      hint: 'Name, logo, team',
      onPress: () => router.push('/business'),
    },
    {
      key: 'more',
      icon: 'options-outline',
      title: 'More',
      value: 'Settings',
      hint: 'Everything else',
      onPress: () => router.push('/more'),
    },
  ];

  const deckPages: DeckPage[] = [
    { theme: 'Money', items: moneyTiles, all: () => router.push('/invoices') },
    { theme: 'People', items: peopleTiles, all: () => router.push('/clients') },
    { theme: 'Smart', items: smartTiles, all: () => router.push('/ask') },
    {
      theme: 'Data and business',
      items: dataTiles,
      all: () => router.push('/more'),
    },
  ]
    .filter((page) => page.items.length > 0)
    .flatMap((page) => {
      const pages = chunk(page.items, 5);
      return pages.map((items, index) => ({
        key: `${page.theme}-${index}`,
        theme: page.theme,
        page: index + 1,
        pages: pages.length,
        items,
        onAll: page.all,
      }));
    });

  const currencyFooter =
    currencies.length > 1 ? (
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.currencyRow}
        accessibilityLabel="Currencies"
      >
        {currencies.map((entry) => {
          const selected = entry.currency === hero.currency;
          return (
            <PressableScale
              key={entry.currency}
              onPress={() => setCurrencyCode(entry.currency)}
              scaleTo={0.94}
              accessibilityLabel={`Show ${entry.currency}`}
              accessibilityState={{ selected }}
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

  const openProfile = () => {
    const next = businesses.find((business) => business.id !== activeBusinessId);
    if (next) setActiveBusiness(next.id);
    else router.push('/business');
  };

  return (
    <Screen edges={['top', 'left', 'right']} glow>
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        directionalLockEnabled
        refreshControl={
          <RefreshControl
            refreshing={summary.isRefetching}
            onRefresh={() => {
              void summary.refetch();
              void reminders.refetch();
            }}
            tintColor={colors.neon}
            colors={[colors.neon]}
          />
        }
      >
        <Reveal>
          <HomeHeader
            firstName={`${greeting()}, ${firstName}`}
            businessName={businessName}
            logoUri={profile.data?.logo?.dataUrl}
            dateLabel={longDate(data?.today)}
            onAvatarPress={openProfile}
            onAsk={() => router.push('/ask')}
            canAsk={canAi}
          />
        </Reveal>

        {summary.isLoading ? (
          <SkeletonHome />
        ) : summary.isError ? (
          <ErrorState
            message={errorMessage(summary.error)}
            onRetry={() => void summary.refetch()}
          />
        ) : (
          <>
            <Reveal delay={motion.stagger}>
              <Carousel
                pages={[
                  <MoneyHero
                    key="money"
                    summary={hero}
                    language={language}
                    footer={currencyFooter}
                  />,
                  <WeekPage key="week" digest={week.data} weekly={weekly} />,
                ]}
                height={196}
                accessibilityLabel="Money, then this week"
              />
            </Reveal>

            <Reveal delay={motion.stagger * 2}>
              <NextActions items={nextItems} />
            </Reveal>

            {quickActions.length > 0 ? (
              <Reveal delay={motion.stagger * 3}>
                <QuickActions actions={quickActions} />
              </Reveal>
            ) : null}

            <Reveal delay={motion.stagger * 4}>
              <FeatureDeck pages={deckPages} />
            </Reveal>

            <Reveal delay={motion.stagger * 5}>
              {firstRun ? (
                <View style={styles.emptyBlock}>
                  <EmptyState
                    title="Your books are empty, and that is fine"
                    message="One invoice is all it takes. Type it, describe it, or photograph a receipt and turn that into a client."
                    actionTitle={canCreate ? 'Create your first invoice' : undefined}
                    onAction={
                      canCreate ? () => router.push('/document/new?docType=invoice') : undefined
                    }
                  />
                </View>
              ) : (
                <DueRecent
                  due={data?.dueSoon ?? []}
                  recent={data?.recent ?? []}
                  onOpen={(document) => router.push(`/document/${document.id}`)}
                  onSeeAll={() => router.push('/invoices')}
                />
              )}
            </Reveal>

            {data && data.currencies.length > 1 ? (
              <Text style={[typeScale.small, { color: colors.textMuted }]}>
                Totals stay per currency; Invoxa never adds different currencies together.
              </Text>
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
  content: {
    paddingTop: spacing.lg,
    paddingBottom: spacing.xxl + spacing.xl,
    gap: spacing.lg,
  },
  currencyRow: {
    gap: spacing.sm,
    paddingRight: spacing.sm,
  },
  currencyChip: {
    borderRadius: radius.pill,
    borderWidth: 1,
    paddingHorizontal: spacing.md,
    paddingVertical: 3,
  },
  currencyText: {
    ...typeScale.tiny,
    letterSpacing: 0.6,
  },
  emptyBlock: {
    minHeight: 154,
    justifyContent: 'center',
  },
});
