import { formatDate, formatMoney } from '@invoxa/shared';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { DocumentRecord } from '../../api/types';
import { Avatar } from '../../components/Avatar';
import { PressableScale } from '../../components/PressableScale';
import { SectionHeader } from '../../components/SectionHeader';
import { Segmented } from '../../components/Segmented';
import { StatusPill } from '../../components/StatusPill';
import { radius, spacing, typeScale } from '../../theme/tokens';
import { useTheme } from '../../theme/ThemeProvider';

type Tab = 'due' | 'recent';
const OPTIONS: { value: Tab; label: string }[] = [
  { value: 'due', label: 'Due soon' },
  { value: 'recent', label: 'Recent' },
];

function DocumentRow({ document, onOpen }: { document: DocumentRecord; onOpen: (document: DocumentRecord) => void }) {
  const { colors } = useTheme();
  return (
    <PressableScale onPress={() => onOpen(document)} scaleTo={0.99}
      accessibilityRole="button"
      accessibilityLabel={`${document.number ?? 'Draft'} for ${document.clientName ?? 'no client'}, ${formatMoney(document.totals.total, document.currency)}, ${document.shownStatus}`}>
      <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        <Avatar name={document.clientName ?? 'No client'} size={38} />
        <View style={styles.copy}>
          <Text style={[styles.client, { color: colors.text }]} numberOfLines={1}>{document.clientName ?? 'No client'}</Text>
          <Text style={[styles.meta, { color: colors.textMuted }]} numberOfLines={1}>
            {document.number ?? 'Draft'} · {document.dueDate ? `Due ${formatDate(document.dueDate)}` : 'No due date'}
          </Text>
        </View>
        <View style={styles.trailing}>
          <Text style={[styles.amount, { color: colors.text }]} numberOfLines={1}>{formatMoney(document.totals.balance, document.currency)}</Text>
          <StatusPill status={document.shownStatus} />
        </View>
      </View>
    </PressableScale>
  );
}

export function DueRecent({ due, recent, onOpen, onSeeAll }: {
  due: DocumentRecord[];
  recent: DocumentRecord[];
  onOpen: (document: DocumentRecord) => void;
  onSeeAll: () => void;
}) {
  const { colors } = useTheme();
  const [tab, setTab] = useState<Tab>('due');
  const documents = (tab === 'due' ? due : recent).slice(0, 4);

  return (
    <View style={styles.section}>
      <SectionHeader title="Invoices" actionLabel="See all" onAction={onSeeAll} />
      <Segmented options={OPTIONS} value={tab} onChange={setTab} accessibilityLabel="Invoices on Home" />
      {documents.length === 0 ? (
        <View style={[styles.empty, { borderColor: colors.border, backgroundColor: colors.surface }]}>
          <Text style={[styles.emptyText, { color: colors.textMuted }]}>
            {tab === 'due' ? 'Nothing due soon. You are up to date.' : 'Your recent invoices will appear here.'}
          </Text>
        </View>
      ) : (
        <View style={styles.list}>
          {documents.map((document) => <DocumentRow key={document.id} document={document} onOpen={onOpen} />)}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: spacing.sm },
  list: { gap: spacing.sm },
  card: {
    minHeight: 76,
    borderRadius: radius.card,
    borderWidth: 1,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  copy: { flex: 1, gap: 3 },
  client: { ...typeScale.bodyStrong },
  meta: { ...typeScale.small, fontSize: 11 },
  trailing: { alignItems: 'flex-end', gap: spacing.xs, maxWidth: '42%' },
  amount: { ...typeScale.bodyStrong, fontSize: 13 },
  empty: {
    minHeight: 72, borderRadius: radius.card, borderWidth: 1,
    alignItems: 'center', justifyContent: 'center', padding: spacing.lg,
  },
  emptyText: { ...typeScale.small, textAlign: 'center' },
});
