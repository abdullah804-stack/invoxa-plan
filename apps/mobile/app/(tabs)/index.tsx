import { can, formatDate, formatMoney } from '@invoxa/shared';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { CurrencySummary, DocumentRecord, ReminderItem } from '../../src/api/types';
import { useProfile, useReminders, useRunRecurring, useSummary } from '../../src/api/hooks';
import { useSession } from '../../src/auth/SessionProvider';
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
import { motion, radius, spacing, typeScale } from '../../src/theme/tokens';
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

type ActionItem = {
  key: string;
  label: string;
  description: string;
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

function ActionTile({ item }: { item: ActionItem }) {
  const { colors } = useTheme();
  return (
    <PressableScale
      onPress={item.onPress}
      scaleTo={0.97}
      accessibilityRole="button"
      accessibilityLabel={`${item.label}. ${item.description}`}
      style={styles.actionHost}
    >
      <View
        style={[styles.actionTile, { backgroundColor: colors.surface, borderColor: colors.border }]}
      >
        <View style={[styles.actionIcon, { backgroundColor: colors.neonSoft }]}>
          <Ionicons name={item.icon} size={19} color={colors.neonText} />
        </View>
        <View style={styles.actionCopy}>
          <Text style={[styles.actionLabel, { color: colors.text }]}>{item.label}</Text>
          <Text style={[styles.actionDescription, { color: colors.textMuted }]} numberOfLines={2}>
            {item.description}
          </Text>
        </View>
        <Ionicons name="chevron-forward" size={17} color={colors.textMuted} />
      </View>
    </PressableScale>
  );
}

function AttentionRow({
  item,
  language,
  canRemind,
  onOpen,
  onRemind,
}: {
  item: ReminderItem;
  language: string;
  canRemind: boolean;
  onOpen: () => void;
  onRemind: () => void;
}) {
  const { colors } = useTheme();
  const overdue = item.daysUntilDue < 0;
  return (
    <View
      style={[styles.attentionRow, { backgroundColor: colors.surface, borderColor: colors.border }]}
    >
      <PressableScale onPress={onOpen} scaleTo={0.99} style={styles.attentionMain}>
        <View style={styles.attentionTop}>
          <Text style={[styles.attentionClient, { color: colors.text }]} numberOfLines={1}>
            {item.clientName ?? 'Client'}
          </Text>
          <View
            style={[
              styles.statusTag,
              { backgroundColor: overdue ? colors.dangerSoft : colors.warningSoft },
            ]}
          >
            <Text
              style={[styles.statusTagText, { color: overdue ? colors.danger : colors.warning }]}
            >
              {overdue ? 'Overdue' : 'Due soon'}
            </Text>
          </View>
        </View>
        <Text style={[styles.attentionMeta, { color: colors.textMuted }]} numberOfLines={1}>
          {item.number ?? 'Invoice'} · {daysPhrase(item.daysUntilDue)}
        </Text>
        <Text style={[styles.attentionAmount, { color: colors.text }]}>
          {formatMoney(item.balance, item.currency, language)}
        </Text>
      </PressableScale>
      {canRemind ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Prepare payment reminder for ${item.clientName ?? 'client'}`}
          onPress={onRemind}
          style={[styles.remindButton, { backgroundColor: colors.neonSoft }]}
          hitSlop={8}
        >
          <Ionicons name="chatbubble-ellipses-outline" size={16} color={colors.neonText} />
          <Text style={[styles.remindText, { color: colors.neonText }]}>Remind</Text>
        </Pressable>
      ) : null}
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
      <View style={styles.recentCopy}>
        <Text style={[styles.recentClient, { color: colors.text }]} numberOfLines={1}>
          {document.clientName ?? 'No client'}
        </Text>
        <Text style={[styles.recentMeta, { color: colors.textMuted }]} numberOfLines={1}>
          {document.number ?? 'Draft'} ·{' '}
          {document.dueDate ? `Due ${formatDate(document.dueDate)}` : 'No due date'}
        </Text>
      </View>
      <View style={styles.recentRight}>
        <Text style={[styles.recentAmount, { color: colors.text }]} numberOfLines={1}>
          {formatMoney(document.totals.total, document.currency, language)}
        </Text>
        <StatusPill status={document.shownStatus} />
      </View>
      <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
    </PressableScale>
  );
}

/**
 * Home is a daily business dashboard: financial position, items needing
 * attention, the few actions people use most, and recent invoices. Navigation
 * to specialist tools stays in the app tabs and More screen rather than being
 * repeated as decorative feature tiles here.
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
      [...(reminders.data?.overdue ?? []), ...(reminders.data?.dueSoon ?? [])]
        .sort((a, b) => b.priority - a.priority)
        .slice(0, 3),
    [reminders.data],
  );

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

  const actions: ActionItem[] = [
    ...(canCreate
      ? [
          {
            key: 'invoice',
            label: 'New invoice',
            description: 'Create and send a bill',
            icon: 'add-circle-outline' as const,
            onPress: () => router.push('/document/new?docType=invoice'),
          },
        ]
      : []),
    ...(canAi
      ? [
          {
            key: 'describe',
            label: 'Describe an invoice',
            description: 'Turn a sentence into an editable draft',
            icon: 'sparkles-outline' as const,
            onPress: () => router.push('/document/ai'),
          },
        ]
      : []),
    ...(canExpenses
      ? [
          {
            key: 'expense',
            label: 'Add an expense',
            description: 'Record a business cost',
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
            description: 'Start or add project time',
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
                    borderColor: selected ? colors.neon : colors.border,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.currencyText,
                    { color: selected ? colors.onNeon : colors.textMuted },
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
    <Screen edges={['top', 'left', 'right']}>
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
          firstName={`${greeting()}, ${firstName}`}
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
                <View style={styles.sectionHeading}>
                  <View>
                    <Text style={[typeScale.eyebrow, { color: colors.textMuted }]}>
                      Financial overview
                    </Text>
                    <Text style={[typeScale.section, { color: colors.text }]}>
                      Your money at a glance
                    </Text>
                  </View>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => router.push('/reports')}
                    hitSlop={10}
                  >
                    <Text style={[styles.link, { color: colors.neonText }]}>Reports</Text>
                  </Pressable>
                </View>
                <MoneyHero summary={hero} language={language} footer={currencyFooter} />
                {currencies.length > 1 ? (
                  <Text style={[styles.helper, { color: colors.textMuted }]}>
                    Each currency is shown separately. Invoxa never combines different currencies.
                  </Text>
                ) : null}
              </View>
            </Reveal>

            {attentionItems.length > 0 ? (
              <Reveal delay={motion.stagger * 2}>
                <View style={styles.section}>
                  <View style={styles.sectionHeading}>
                    <View style={styles.headingCopy}>
                      <Text style={[typeScale.eyebrow, { color: colors.textMuted }]}>Priority</Text>
                      <Text style={[typeScale.section, { color: colors.text }]}>
                        Needs your attention
                      </Text>
                    </View>
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => router.push('/invoices?filter=unpaid')}
                      hitSlop={10}
                    >
                      <Text style={[styles.link, { color: colors.neonText }]}>All unpaid</Text>
                    </Pressable>
                  </View>
                  {attentionItems.map((item) => (
                    <AttentionRow
                      key={item.id}
                      item={item}
                      language={language}
                      canRemind={canRemind}
                      onOpen={() => router.push(`/document/${item.id}`)}
                      onRemind={() => askReminder(item)}
                    />
                  ))}
                </View>
              </Reveal>
            ) : (
              <Reveal delay={motion.stagger * 2}>
                <View
                  style={[
                    styles.clearState,
                    { borderColor: colors.border, backgroundColor: colors.surface },
                  ]}
                >
                  <View style={[styles.clearIcon, { backgroundColor: colors.successSoft }]}>
                    <Ionicons name="checkmark-circle-outline" size={20} color={colors.success} />
                  </View>
                  <View style={styles.headingCopy}>
                    <Text style={[styles.clearTitle, { color: colors.text }]}>
                      You're up to date
                    </Text>
                    <Text style={[styles.helper, { color: colors.textMuted }]}>
                      No overdue or upcoming invoices need your attention.
                    </Text>
                  </View>
                </View>
              </Reveal>
            )}

            {actions.length > 0 ? (
              <Reveal delay={motion.stagger * 3}>
                <View style={styles.section}>
                  <View style={styles.sectionHeading}>
                    <View>
                      <Text style={[typeScale.eyebrow, { color: colors.textMuted }]}>
                        Get things done
                      </Text>
                      <Text style={[typeScale.section, { color: colors.text }]}>Quick actions</Text>
                    </View>
                  </View>
                  <View style={styles.actionGrid}>
                    {actions.map((item) => (
                      <ActionTile key={item.key} item={item} />
                    ))}
                  </View>
                </View>
              </Reveal>
            ) : null}

            <Reveal delay={motion.stagger * 4}>
              <View style={styles.section}>
                <View style={styles.sectionHeading}>
                  <View>
                    <Text style={[typeScale.eyebrow, { color: colors.textMuted }]}>
                      Latest activity
                    </Text>
                    <Text style={[typeScale.section, { color: colors.text }]}>Recent invoices</Text>
                  </View>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => router.push('/invoices')}
                    hitSlop={10}
                  >
                    <Text style={[styles.link, { color: colors.neonText }]}>View all</Text>
                  </Pressable>
                </View>
                {recent.length > 0 ? (
                  <View
                    style={[
                      styles.recentList,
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
  content: {
    paddingTop: spacing.lg,
    paddingBottom: spacing.xxl + spacing.xl,
    gap: spacing.xl,
  },
  section: {
    gap: spacing.md,
  },
  sectionHeading: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  headingCopy: {
    flex: 1,
    gap: spacing.xs,
  },
  link: {
    ...typeScale.small,
  },
  helper: {
    ...typeScale.small,
    lineHeight: 18,
  },
  currencyRow: {
    gap: spacing.sm,
    paddingTop: spacing.xs,
    paddingRight: spacing.sm,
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
  attentionRow: {
    borderWidth: 1,
    borderRadius: radius.card,
    padding: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  attentionMain: {
    flex: 1,
    gap: spacing.xs,
  },
  attentionTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  attentionClient: {
    ...typeScale.bodyStrong,
    flex: 1,
  },
  statusTag: {
    borderRadius: radius.pill,
    paddingHorizontal: spacing.sm,
    paddingVertical: 3,
  },
  statusTagText: {
    ...typeScale.tiny,
    fontSize: 10,
  },
  attentionMeta: {
    ...typeScale.tiny,
    fontFamily: 'Inter_400Regular',
  },
  attentionAmount: {
    ...typeScale.bodyStrong,
  },
  remindButton: {
    minHeight: 38,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
  },
  remindText: {
    ...typeScale.tiny,
  },
  actionGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  actionHost: {
    width: '48%',
    flexGrow: 1,
    minWidth: '45%',
  },
  actionTile: {
    minHeight: 94,
    borderWidth: 1,
    borderRadius: radius.card,
    padding: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  actionIcon: {
    width: 36,
    height: 36,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionCopy: {
    flex: 1,
    gap: 3,
  },
  actionLabel: {
    ...typeScale.small,
    fontSize: 12,
  },
  actionDescription: {
    ...typeScale.tiny,
    fontSize: 10,
    lineHeight: 14,
    fontFamily: 'Inter_400Regular',
  },
  recentList: {
    borderWidth: 1,
    borderRadius: radius.card,
    paddingHorizontal: spacing.md,
  },
  recentRow: {
    minHeight: 70,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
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
    gap: spacing.xs,
    maxWidth: '38%',
  },
  recentAmount: {
    ...typeScale.small,
    fontSize: 12,
  },
  separator: {
    height: StyleSheet.hairlineWidth,
  },
  clearState: {
    borderWidth: 1,
    borderRadius: radius.card,
    padding: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  clearIcon: {
    width: 38,
    height: 38,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  clearTitle: {
    ...typeScale.bodyStrong,
  },
  firstRunNote: {
    borderRadius: radius.card,
    padding: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  firstRunText: {
    ...typeScale.small,
    flex: 1,
  },
});
