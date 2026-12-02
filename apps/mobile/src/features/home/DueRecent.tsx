import { formatDate, formatMoney } from '@invoxa/shared';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { DocumentRecord } from '../../api/types';
import { Avatar } from '../../components/Avatar';
import { PressableScale } from '../../components/PressableScale';
import { Segmented } from '../../components/Segmented';
import { StatusPill } from '../../components/StatusPill';
import { radius, spacing, typeScale } from '../../theme/tokens';
import { useTheme } from '../../theme/ThemeProvider';
import { Carousel } from './Carousel';

type Tab = 'due' | 'recent';

const OPTIONS: { value: Tab; label: string }[] = [
  { value: 'due', label: 'Due soon' },
  { value: 'recent', label: 'Recent' },
];

const CARD_HEIGHT = 96;

function DocumentCard({
  document,
  onOpen,
}: {
  document: DocumentRecord;
  onOpen: (document: DocumentRecord) => void;
}) {
  const { colors } = useTheme();

  return (
    <PressableScale
      onPress={() => onOpen(document)}
      scaleTo={0.97}
      accessibilityLabel={`${document.number ?? 'Draft'} for ${
        document.clientName ?? 'no client'
      }, ${formatMoney(document.totals.total, document.currency)}, ${document.shownStatus}`}
      style={styles.cardHost}
    >
      <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        <View style={styles.top}>
          <Avatar name={document.clientName ?? 'No client'} size={24} />
          <Text style={[styles.client, { color: colors.text }]} numberOfLines={1}>
            {document.clientName ?? 'No client'}
          </Text>
          <StatusPill status={document.shownStatus} />
        </View>
        <View style={styles.bottom}>
          <Text style={[styles.amount, { color: colors.text }]} numberOfLines={1}>
            {formatMoney(document.totals.total, document.currency)}
          </Text>
          <Text style={[styles.meta, { color: colors.textMuted }]} numberOfLines={1}>
            {document.dueDate
              ? `Due ${formatDate(document.dueDate)}`
              : (document.number ?? 'No date yet')}
          </Text>
        </View>
      </View>
    </PressableScale>
  );
}

/**
 * Due soon and Recent in one block: a two-option toggle chooses which row is
 * showing, and either way the invoices sit in a sideways row of wide cards.
 * An empty row keeps the block's height, so the page does not jump when the
 * first invoice arrives.
 */
export function DueRecent({
  due,
  recent,
  onOpen,
  onSeeAll,
}: {
  due: DocumentRecord[];
  recent: DocumentRecord[];
  onOpen: (document: DocumentRecord) => void;
  onSeeAll: () => void;
}) {
  const { colors } = useTheme();
  const [tab, setTab] = useState<Tab>('due');
  const documents = (tab === 'due' ? due : recent).slice(0, 8);

  return (
    <View style={styles.section}>
      <View style={styles.head}>
        <View style={styles.toggle}>
          <Segmented
            options={OPTIONS}
            value={tab}
            onChange={setTab}
            accessibilityLabel="Invoices on Home"
          />
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="See all invoices"
          onPress={onSeeAll}
          hitSlop={10}
        >
          <Text style={[styles.all, { color: colors.neonText }]}>See all</Text>
        </Pressable>
      </View>

      {documents.length === 0 ? (
        <View style={[styles.empty, { borderColor: colors.border }]}>
          <Text style={[styles.emptyText, { color: colors.textMuted }]}>
            {tab === 'due'
              ? 'Nothing due this week. Your next invoice will appear here.'
              : 'Your first invoice will show up here.'}
          </Text>
        </View>
      ) : (
        <Carousel
          pages={documents.map((document) => (
            <DocumentCard key={document.id} document={document} onOpen={onOpen} />
          ))}
          height={CARD_HEIGHT}
          accessibilityLabel={tab === 'due' ? 'Due soon' : 'Recent'}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  section: {
    gap: spacing.sm,
  },
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: 32,
  },
  toggle: {
    flex: 1,
  },
  all: {
    ...typeScale.small,
  },
  cardHost: {
    flex: 1,
  },
  card: {
    flex: 1,
    justifyContent: 'center',
    gap: spacing.sm,
    borderRadius: radius.card,
    borderWidth: 1,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
  },
  top: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  client: {
    ...typeScale.bodyStrong,
    flex: 1,
  },
  bottom: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  amount: {
    ...typeScale.bodyStrong,
  },
  meta: {
    ...typeScale.small,
    fontSize: 11,
    lineHeight: 14,
  },
  empty: {
    height: CARD_HEIGHT,
    borderRadius: radius.card,
    borderWidth: 1,
    borderStyle: 'dashed',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.lg,
  },
  emptyText: {
    ...typeScale.small,
    textAlign: 'center',
  },
});
