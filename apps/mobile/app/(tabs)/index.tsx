import { can, daysBetween, formatDate, formatMoney } from '@invoxa/shared';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Button } from '../../src/components/Button';
import { Card } from '../../src/components/Card';
import { DocumentRow } from '../../src/components/DocumentRow';
import { IconTile } from '../../src/components/IconTile';
import { Monogram } from '../../src/components/Monogram';
import { ReminderSheet } from '../../src/components/ReminderSheet';
import { Reveal } from '../../src/components/Reveal';
import { Screen } from '../../src/components/Screen';
import { SectionHeader } from '../../src/components/SectionHeader';
import { Skeleton, SkeletonRows } from '../../src/components/Skeleton';
import { WeekCard } from '../../src/components/WeekCard';
import { ErrorState } from '../../src/components/States';
import { useProfile, useReminders, useRunRecurring, useSummary } from '../../src/api/hooks';
import { useWeekDigest } from '../../src/api/week';
import { useSession } from '../../src/auth/SessionProvider';
import { errorMessage } from '../../src/lib/errors';
import { longDate, roleLabel } from '../../src/lib/labels';
import { fonts, radius, spacing, typeScale } from '../../src/theme/tokens';
import { useTheme } from '../../src/theme/ThemeProvider';
import type {
  CurrencySummary,
  LateRisk,
  ReminderItem,
  ReminderList,
  Summary,
} from '../../src/api/types';

function greeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 18) return 'Good afternoon';
  return 'Good evening';
}

type IconName = React.ComponentProps<typeof Ionicons>['name'];

type NextPayment = {
  id: string;
  clientName: string | null;
  number: string | null;
  amount: number;
  currency: string;
  dueDate: string;
  daysLeft: number;
};

type ReminderTarget = {
  id: string;
  clientName: string | null;
  number: string | null;
  amount: number;
  currency: string;
  dueDate: string | null;
  daysUntilDue: number;
};

const RISK_LABELS: Record<LateRisk, string> = {
  unknown: '',
  usually_on_time: 'Pays on time',
  sometimes_late: 'Sometimes late',
  likely_late: 'Often late',
};

/** Short enough to survive a 320pt row: "12d late", "Tomorrow", "5d left". */
function shortTiming(daysUntilDue: number): string {
  if (daysUntilDue === 0) return 'Due today';
  if (daysUntilDue === 1) return 'Tomorrow';
  if (daysUntilDue > 1) return `${daysUntilDue}d left`;
  return `${Math.abs(daysUntilDue)}d late`;
}

/**
 * The money list: biggest amount first, weighted by how late it is. Only three
 * rows, because the point is to make the next call obvious, not to be a ledger.
 */
function chaseFor(reminders?: ReminderList): ReminderItem[] {
  if (!reminders) return [];
  return [...reminders.overdue, ...reminders.dueSoon]
    .sort((a, b) => b.priority - a.priority)
    .slice(0, 3);
}

function ChaseRow({
  item,
  onOpen,
  onRemind,
}: {
  item: ReminderItem;
  onOpen: () => void;
  onRemind: () => void;
}) {
  const { colors } = useTheme();
  const risk = RISK_LABELS[item.lateRisk];

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${item.number ?? 'Invoice'} for ${
        item.clientName ?? 'no client'
      }, ${formatMoney(item.balance, item.currency)}, ${daysLabel(item.daysUntilDue)}${risk ? `, ${risk}` : ''}`}
      onPress={onOpen}
      style={({ pressed }) => (pressed ? styles.pressed : null)}
    >
      <View style={styles.chaseRow}>
        <Monogram name={item.clientName ?? 'No client'} size={32} tone="soft" />
        <View style={styles.chaseText}>
          <Text style={[styles.chaseName, { color: colors.text }]} numberOfLines={1}>
            {item.clientName ?? 'No client'}
          </Text>
          <Text style={[styles.note, { color: colors.textMuted }]} numberOfLines={1}>
            {[shortTiming(item.daysUntilDue), risk].filter(Boolean).join(' · ')}
          </Text>
        </View>
        <View style={styles.chaseRight}>
          <Text style={[styles.chaseAmount, { color: colors.text }]} numberOfLines={1}>
            {formatMoney(item.balance, item.currency)}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Send ${item.clientName ?? 'the client'} a reminder`}
            onPress={onRemind}
            hitSlop={6}
            style={({ pressed }) => [
              styles.remindSmall,
              { backgroundColor: colors.inverse },
              pressed ? styles.pressed : null,
            ]}
          >
            <Ionicons name="paper-plane-outline" size={11} color={colors.onInverse} />
            <Text style={[styles.remindSmallLabel, { color: colors.onInverse }]}>Remind</Text>
          </Pressable>
        </View>
      </View>
    </Pressable>
  );
}

function daysLabel(daysLeft: number): string {
  if (daysLeft < -1) return `${Math.abs(daysLeft)} days overdue`;
  if (daysLeft === -1) return '1 day overdue';
  if (daysLeft === 0) return 'Due today';
  if (daysLeft === 1) return 'Due tomorrow';
  return `Due in ${daysLeft} days`;
}

/**
 * The one invoice to point at next: the earliest unpaid one, overdue included.
 * Reminders cover the near horizon and part-paid invoices; the summary covers
 * anything further out, so between them the soonest date always wins.
 */
function nextPaymentFor(summary?: Summary, reminders?: ReminderList): NextPayment | null {
  const today = summary?.today ?? reminders?.today;
  if (!today) return null;

  const candidates: NextPayment[] = [
    ...(reminders?.overdue ?? []),
    ...(reminders?.dueSoon ?? []),
  ].map((item) => ({
    id: item.id,
    clientName: item.clientName,
    number: item.number,
    amount: item.balance,
    currency: item.currency,
    dueDate: item.dueDate,
    daysLeft: item.daysUntilDue,
  }));

  for (const document of summary?.dueSoon ?? []) {
    if (!document.dueDate) continue;
    candidates.push({
      id: document.id,
      clientName: document.clientName,
      number: document.number,
      amount: document.totals.balance,
      currency: document.currency,
      dueDate: document.dueDate,
      daysLeft: daysBetween(today, document.dueDate),
    });
  }

  candidates.sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  return candidates[0] ?? null;
}

/** Drafts, sent, paid and overdue at a glance: the dashboard's own numbers. */
function CountsStrip({ counts }: { counts: Summary['counts'] }) {
  const { colors } = useTheme();
  const cells = [
    { label: 'Drafts', value: counts.draft },
    { label: 'Sent', value: counts.sent },
    { label: 'Paid', value: counts.paid },
    { label: 'Overdue', value: counts.overdue },
  ];

  return (
    <View style={[styles.counts, { backgroundColor: colors.surface, borderColor: colors.border }]}>
      {cells.map((cell, index) => (
        <View
          key={cell.label}
          style={[
            styles.countCell,
            index > 0 ? [styles.countDivider, { borderLeftColor: colors.border }] : null,
          ]}
        >
          <Text style={[styles.countValue, { color: colors.text }]}>{cell.value}</Text>
          <Text style={[typeScale.eyebrow, { color: colors.textMuted }]}>{cell.label}</Text>
        </View>
      ))}
    </View>
  );
}

function CurrencyCard({ summary }: { summary: CurrencySummary }) {
  const { colors } = useTheme();

  const stats = [
    { label: 'Billed', value: summary.billed },
    { label: 'Paid', value: summary.paid },
    { label: 'Overdue', value: summary.overdue },
  ];

  return (
    <View style={[styles.hero, { backgroundColor: colors.inverse }]}>
      <View style={styles.heroTop}>
        <View style={styles.heroText}>
          <Text style={[typeScale.eyebrow, { color: colors.inverseMuted }]}>
            Outstanding · {summary.currency}
          </Text>
          <Text
            style={[styles.heroAmount, { color: colors.onInverse }]}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.7}
          >
            {formatMoney(summary.outstanding, summary.currency)}
          </Text>
        </View>
        <IconTile name="trending-up-outline" inverse />
      </View>
      <View style={[styles.heroStats, { borderTopColor: colors.inverseBorder }]}>
        {stats.map((stat) => (
          <View key={stat.label} style={styles.stat}>
            <Text style={[typeScale.eyebrow, { color: colors.inverseMuted }]}>{stat.label}</Text>
            <Text
              style={[styles.statValue, { color: colors.onInverse }]}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.7}
            >
              {formatMoney(stat.value, summary.currency)}
            </Text>
          </View>
        ))}
      </View>
    </View>
  );
}

export default function DashboardScreen() {
  const { colors } = useTheme();
  const router = useRouter();
  const { user, businesses, activeBusinessId, activeRole } = useSession();
  const summary = useSummary();
  const reminders = useReminders();
  const profile = useProfile();
  const week = useWeekDigest();
  const runRecurring = useRunRecurring();
  const ranRecurring = useRef(false);
  const [reminderTarget, setReminderTarget] = useState<ReminderTarget | null>(null);

  useEffect(() => {
    if (ranRecurring.current || !activeRole || !can(activeRole, 'drafts:create')) return;
    ranRecurring.current = true;
    // Idempotent: called on app open, as docs/limits.md requires.
    runRecurring.mutate(undefined, { onError: () => undefined });
  }, [activeRole]);

  const businessName =
    businesses.find((business) => business.id === activeBusinessId)?.name ?? 'Your business';
  const firstName = user?.name.split(' ')[0] ?? 'there';
  const data = summary.data;
  const totalDocuments = data
    ? Object.values(data.counts).reduce((sum, count) => sum + count, 0)
    : 0;
  const hasDocuments = totalDocuments > 0;
  const canCreate = activeRole ? can(activeRole, 'drafts:create') : false;
  const canUseAi = activeRole ? can(activeRole, 'ai:use') : false;
  const nextPayment = nextPaymentFor(summary.data, reminders.data);
  const chase = chaseFor(reminders.data);

  // The whole app in one quiet list: every tool says in one line what it does.
  const tools: { icon: IconName; title: string; hint: string; onPress: () => void }[] = [
    {
      icon: 'wallet-outline',
      title: 'Expenses',
      hint: 'What you spent, and this month',
      onPress: () => router.push('/expenses'),
    },
    {
      icon: 'stats-chart-outline',
      title: 'Reports',
      hint: 'Cash flow, tax and statements',
      onPress: () => router.push('/reports'),
    },
    ...(canUseAi
      ? [
          {
            icon: 'chatbubbles-outline' as IconName,
            title: 'Ask your books',
            hint: 'Who owes me? How much this year?',
            onPress: () => router.push('/ask'),
          },
        ]
      : []),
    ...(canUseAi
      ? [
          {
            icon: 'create-outline' as IconName,
            title: 'Write it',
            hint: 'Scope, terms and statement notes',
            onPress: () => router.push('/write'),
          },
        ]
      : []),
    ...(canCreate
      ? [
          {
            icon: 'repeat-outline' as IconName,
            title: 'Repeat an invoice',
            hint: 'Same lines, your usual prices',
            onPress: () => router.push('/quick'),
          },
        ]
      : []),
  ];

  return (
    <Screen edges={['top', 'left', 'right']}>
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={summary.isRefetching}
            onRefresh={() => void summary.refetch()}
            tintColor={colors.textMuted}
          />
        }
      >
        <Reveal>
          <View style={styles.header}>
            <View style={styles.headerText}>
              <Text style={[typeScale.eyebrow, { color: colors.textMuted }]}>
                {greeting()}, {firstName}
              </Text>
              <Text style={[styles.businessName, { color: colors.text }]} numberOfLines={1}>
                {businessName}
              </Text>
              <Text style={[styles.headerMeta, { color: colors.textMuted }]} numberOfLines={1}>
                {[longDate(summary.data?.today), roleLabel(activeRole)].filter(Boolean).join(' · ')}
              </Text>
            </View>
            <Monogram name={businessName} size={46} />
          </View>
        </Reveal>

        {summary.isLoading ? (
          <View style={styles.loading}>
            <Skeleton height={168} />
            <Skeleton height={22} width="45%" />
            <SkeletonRows rows={3} />
          </View>
        ) : summary.isError ? (
          <ErrorState
            message={errorMessage(summary.error)}
            onRetry={() => void summary.refetch()}
          />
        ) : !data || !hasDocuments ? (
          <Card style={styles.startCard}>
            <Text style={[styles.sectionTitle, { color: colors.text }]}>Start here</Text>
            <Text style={[styles.note, { color: colors.textMuted }]}>
              Your first invoice takes about a minute, {firstName}:
            </Text>
            <View style={styles.startSteps}>
              <Text style={[styles.startStep, { color: colors.text }]}>
                1. Type the client's name — no client record needed.
              </Text>
              <Text style={[styles.startStep, { color: colors.text }]}>
                2. Add each line and its price; the totals are worked out for you.
              </Text>
              <Text style={[styles.startStep, { color: colors.text }]}>
                3. Preview the PDF, then share it or send it by email.
              </Text>
            </View>
            {canCreate ? (
              <Button
                title="Create your first invoice"
                onPress={() => router.push('/document/new?docType=invoice')}
              />
            ) : null}
            <Text style={[styles.note, { color: colors.textMuted }]}>
              In a hurry? Tap Describe it and write one sentence, such as “3 days of design at 450
              for Acme”. Your logo and address can wait: Settings → Edit.
            </Text>
          </Card>
        ) : (
          <>
            {data.currencies.length > 0 ? (
              <>
                <Reveal delay={100}>
                  <View style={styles.currencies}>
                    {data.currencies.map((currency) => (
                      <CurrencyCard key={currency.currency} summary={currency} />
                    ))}
                  </View>
                </Reveal>
                <Text style={[styles.note, { color: colors.textMuted }]}>
                  Totals are per currency and are never added together.
                </Text>
              </>
            ) : (
              <Card>
                <Text style={[styles.note, { color: colors.textMuted }]}>
                  Drafts are not counted as outstanding. Issue an invoice to start tracking what you
                  are owed.
                </Text>
              </Card>
            )}

            <Reveal delay={120}>
              <View style={styles.actionsRow}>
                {canCreate ? (
                  <Button
                    title="New invoice"
                    icon="add"
                    onPress={() => router.push('/document/new?docType=invoice')}
                    style={styles.actionButton}
                  />
                ) : null}
                {canUseAi ? (
                  <Button
                    title="Describe it"
                    icon="sparkles-outline"
                    variant="secondary"
                    onPress={() => router.push('/document/ai')}
                    style={styles.actionButton}
                  />
                ) : null}
              </View>
            </Reveal>

            {chase.length > 0 ? (
              <View style={styles.section}>
                <SectionHeader
                  title="Chase today"
                  meta={`${reminders.data?.overdue.length ?? 0} overdue`}
                  actionLabel="All invoices"
                  onAction={() => router.push('/invoices')}
                />
                <Card style={styles.listCard}>
                  {chase.map((item, index) => (
                    <View
                      key={item.id}
                      style={[
                        index > 0 ? [styles.separator, { borderTopColor: colors.border }] : null,
                      ]}
                    >
                      <ChaseRow
                        item={item}
                        onOpen={() => router.push(`/document/${item.id}`)}
                        onRemind={() =>
                          setReminderTarget({
                            id: item.id,
                            clientName: item.clientName,
                            number: item.number,
                            amount: item.balance,
                            currency: item.currency,
                            dueDate: item.dueDate,
                            daysUntilDue: item.daysUntilDue,
                          })
                        }
                      />
                    </View>
                  ))}
                </Card>
              </View>
            ) : null}

            <Reveal delay={140}>
              <CountsStrip counts={data.counts} />
            </Reveal>

            {week.data ? (
              <Reveal delay={160}>
                <WeekCard digest={week.data} />
              </Reveal>
            ) : null}

            {nextPayment && chase.length === 0 ? (
              <Reveal delay={180}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Open ${nextPayment.number ?? 'the invoice'} for ${
                    nextPayment.clientName ?? 'no client'
                  }, ${formatMoney(
                    nextPayment.amount,
                    nextPayment.currency,
                  )}, ${daysLabel(nextPayment.daysLeft)}`}
                  onPress={() => router.push(`/document/${nextPayment.id}`)}
                >
                  <View
                    style={[
                      styles.next,
                      { backgroundColor: colors.surface, borderColor: colors.border },
                    ]}
                  >
                    <View style={styles.nextHeader}>
                      <Text style={[typeScale.eyebrow, { color: colors.textMuted }]}>
                        Next payment
                      </Text>
                      <View
                        style={[
                          styles.nextBadge,
                          {
                            backgroundColor:
                              nextPayment.daysLeft < 0 ? colors.dangerSoft : colors.surfaceMuted,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.nextBadgeLabel,
                            {
                              color: nextPayment.daysLeft < 0 ? colors.danger : colors.textMuted,
                            },
                          ]}
                        >
                          {daysLabel(nextPayment.daysLeft)}
                        </Text>
                      </View>
                    </View>
                    <View style={styles.nextBody}>
                      <Monogram
                        name={nextPayment.clientName ?? 'No client'}
                        size={36}
                        tone="soft"
                      />
                      <View style={styles.nextText}>
                        <Text
                          style={[styles.sectionTitle, { color: colors.text }]}
                          numberOfLines={1}
                        >
                          {nextPayment.clientName ?? 'No client'}
                        </Text>
                        <Text style={[styles.note, { color: colors.textMuted }]} numberOfLines={1}>
                          {[nextPayment.number, `Due ${formatDate(nextPayment.dueDate)}`]
                            .filter(Boolean)
                            .join(' · ')}
                        </Text>
                      </View>
                      <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
                    </View>
                    <View style={[styles.nextFooter, { borderTopColor: colors.border }]}>
                      <Text
                        style={[styles.nextAmountValue, { color: colors.text }]}
                        numberOfLines={1}
                        adjustsFontSizeToFit
                        minimumFontScale={0.7}
                      >
                        {formatMoney(nextPayment.amount, nextPayment.currency)}
                      </Text>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`Send ${
                          nextPayment.clientName ?? 'the client'
                        } a reminder about ${nextPayment.number ?? 'this invoice'}`}
                        onPress={() =>
                          setReminderTarget({
                            id: nextPayment.id,
                            clientName: nextPayment.clientName,
                            number: nextPayment.number,
                            amount: nextPayment.amount,
                            currency: nextPayment.currency,
                            dueDate: nextPayment.dueDate,
                            daysUntilDue: nextPayment.daysLeft,
                          })
                        }
                        style={({ pressed }) => [
                          styles.remind,
                          { backgroundColor: colors.inverse },
                          pressed ? styles.pressed : null,
                        ]}
                      >
                        <Ionicons name="paper-plane-outline" size={13} color={colors.onInverse} />
                        <Text style={[styles.remindLabel, { color: colors.onInverse }]}>
                          Remind
                        </Text>
                      </Pressable>
                    </View>
                  </View>
                </Pressable>
              </Reveal>
            ) : null}

            <View style={styles.section}>
              <SectionHeader title="Tools" />
              <Card style={styles.listCard}>
                {tools.map((tool, index) => (
                  <View
                    key={tool.title}
                    style={[
                      index > 0 ? [styles.separator, { borderTopColor: colors.border }] : null,
                    ]}
                  >
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`${tool.title}. ${tool.hint}`}
                      onPress={tool.onPress}
                      style={({ pressed }) => [styles.toolRow, pressed ? styles.pressed : null]}
                    >
                      <IconTile name={tool.icon} size={34} />
                      <View style={styles.toolText}>
                        <Text style={[styles.toolTitle, { color: colors.text }]} numberOfLines={1}>
                          {tool.title}
                        </Text>
                        <Text
                          style={[styles.toolHint, { color: colors.textMuted }]}
                          numberOfLines={1}
                        >
                          {tool.hint}
                        </Text>
                      </View>
                      <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
                    </Pressable>
                  </View>
                ))}
              </Card>
            </View>

            {data.dueSoon.length > 0 ? (
              <View style={styles.section}>
                <SectionHeader
                  title="Due soon"
                  actionLabel="All invoices"
                  onAction={() => router.push('/invoices')}
                />
                <Card style={styles.listCard}>
                  {data.dueSoon.map((document, index) => (
                    <View
                      key={document.id}
                      style={[
                        index > 0 ? [styles.separator, { borderTopColor: colors.border }] : null,
                      ]}
                    >
                      <DocumentRow
                        document={document}
                        onPress={() => router.push(`/document/${document.id}`)}
                      />
                    </View>
                  ))}
                </Card>
              </View>
            ) : null}

            <View style={styles.section}>
              <SectionHeader
                title="Recent"
                actionLabel="All invoices"
                onAction={() => router.push('/invoices')}
              />
              {data.recent.length === 0 ? (
                <Card style={styles.listCard}>
                  <Text style={[styles.emptyLine, { color: colors.textMuted }]}>
                    No documents yet. Your first invoice shows up here.
                  </Text>
                </Card>
              ) : (
                <Card style={styles.listCard}>
                  {data.recent.map((document, index) => (
                    <View
                      key={document.id}
                      style={[
                        index > 0 ? [styles.separator, { borderTopColor: colors.border }] : null,
                      ]}
                    >
                      <DocumentRow
                        document={document}
                        onPress={() => router.push(`/document/${document.id}`)}
                      />
                    </View>
                  ))}
                </Card>
              )}
            </View>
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
    padding: spacing.xl,
    gap: spacing.lg,
    paddingBottom: spacing.xxl,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  headerText: {
    flex: 1,
    gap: 2,
  },
  businessName: {
    ...typeScale.title,
  },
  headerMeta: {
    ...typeScale.small,
    marginTop: 2,
  },
  actionsRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  actionButton: {
    flex: 1,
  },
  toolRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
  },
  toolText: {
    flex: 1,
    gap: 2,
  },
  toolTitle: {
    ...typeScale.bodyStrong,
  },
  toolHint: {
    ...typeScale.small,
  },
  counts: {
    flexDirection: 'row',
    borderWidth: 1,
    borderRadius: radius.lg,
    overflow: 'hidden',
  },
  countCell: {
    flex: 1,
    alignItems: 'center',
    gap: 3,
    paddingVertical: spacing.md,
  },
  countDivider: {
    borderLeftWidth: StyleSheet.hairlineWidth,
  },
  countValue: {
    ...typeScale.section,
  },
  next: {
    borderWidth: 1,
    borderRadius: radius.lg,
    padding: spacing.lg,
    gap: spacing.sm,
  },
  remind: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 34,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.md,
  },
  remindLabel: {
    fontFamily: fonts.bodySemibold,
    fontSize: 13,
    lineHeight: 16,
  },
  pressed: {
    opacity: 0.7,
  },
  nextHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  nextBadge: {
    borderRadius: radius.pill,
    paddingHorizontal: spacing.sm,
    paddingVertical: 3,
  },
  nextBadgeLabel: {
    ...typeScale.tiny,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  nextBody: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  nextText: {
    flex: 1,
    gap: 2,
  },
  nextFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: spacing.md,
  },
  nextAmountValue: {
    flex: 1,
    fontFamily: fonts.heading,
    fontSize: 20,
    lineHeight: 26,
    letterSpacing: -0.3,
  },
  loading: {
    gap: spacing.lg,
  },
  currencies: {
    gap: spacing.md,
  },
  hero: {
    borderRadius: radius.xl,
    padding: spacing.lg,
    gap: spacing.lg,
  },
  heroTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.md,
  },
  heroText: {
    flex: 1,
    gap: spacing.xs,
  },
  heroAmount: {
    ...typeScale.money,
  },
  heroStats: {
    flexDirection: 'row',
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: spacing.md,
    gap: spacing.sm,
  },
  stat: {
    flex: 1,
    gap: 3,
  },
  statValue: {
    ...typeScale.bodyStrong,
  },
  note: {
    ...typeScale.small,
  },
  startCard: {
    gap: spacing.md,
  },
  startSteps: {
    gap: spacing.sm,
  },
  startStep: {
    ...typeScale.body,
  },
  chase: {
    gap: spacing.sm,
  },
  chaseRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
  },
  chaseText: {
    flex: 1,
    gap: 2,
  },
  chaseName: {
    ...typeScale.bodyStrong,
  },
  chaseRight: {
    alignItems: 'flex-end',
    gap: 4,
  },
  chaseAmount: {
    ...typeScale.bodyStrong,
  },
  remindSmall: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    height: 24,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.sm,
  },
  remindSmallLabel: {
    fontFamily: fonts.bodySemibold,
    fontSize: 11,
    lineHeight: 14,
  },
  section: {
    gap: spacing.sm,
  },
  sectionTitle: {
    ...typeScale.section,
  },
  listCard: {
    padding: 0,
    overflow: 'hidden',
  },
  separator: {
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  emptyLine: {
    ...typeScale.body,
    padding: spacing.lg,
  },
});
