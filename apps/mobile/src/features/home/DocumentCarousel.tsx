import { formatDate } from '@invoxa/shared';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import type { DocumentRecord } from '../../api/types';
import { Avatar } from '../../components/Avatar';
import { Money } from '../../components/Money';
import { PressableScale } from '../../components/PressableScale';
import { SectionHeader } from '../../components/SectionHeader';
import { StatusPill } from '../../components/StatusPill';
import { radius, spacing, typeScale } from '../../theme/tokens';
import { useTheme } from '../../theme/ThemeProvider';

/**
 * Due soon and Recent as sideways cards: one invoice per card, big enough to
 * read the client and the amount without opening it.
 */
export function DocumentCarousel({
  title,
  documents,
  emptyMessage,
  onOpen,
  onSeeAll,
}: {
  title: string;
  documents: DocumentRecord[];
  emptyMessage: string;
  onOpen: (document: DocumentRecord) => void;
  onSeeAll: () => void;
}) {
  const { colors } = useTheme();

  return (
    <View style={styles.section}>
      <SectionHeader title={title} actionLabel="See all" onAction={onSeeAll} />
      {documents.length === 0 ? (
        <Text style={[styles.empty, { color: colors.textMuted }]}>{emptyMessage}</Text>
      ) : (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.row}
        >
          {documents.slice(0, 8).map((document) => (
            <PressableScale
              key={document.id}
              onPress={() => onOpen(document)}
              scaleTo={0.96}
              accessibilityLabel={`${document.number ?? 'Draft'} for ${
                document.clientName ?? 'no client'
              }, ${document.shownStatus}`}
            >
              <View
                style={[
                  styles.card,
                  { backgroundColor: colors.surface, borderColor: colors.border },
                ]}
              >
                <View style={styles.cardTop}>
                  <Avatar name={document.clientName ?? 'No client'} size={28} />
                  <StatusPill status={document.shownStatus} />
                </View>
                <Text style={[styles.client, { color: colors.text }]} numberOfLines={1}>
                  {document.clientName ?? 'No client'}
                </Text>
                <Money
                  amount={document.totals.total}
                  currency={document.currency}
                  size="md"
                />
                <Text style={[styles.meta, { color: colors.textMuted }]} numberOfLines={1}>
                  {document.dueDate
                    ? `Due ${formatDate(document.dueDate)}`
                    : (document.number ?? 'No date yet')}
                </Text>
              </View>
            </PressableScale>
          ))}
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  section: {
    gap: spacing.sm,
  },
  row: {
    gap: spacing.sm,
    paddingRight: spacing.sm,
  },
  card: {
    width: 210,
    borderRadius: radius.card,
    borderWidth: 1,
    padding: spacing.md,
    gap: spacing.xs,
  },
  cardTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    marginBottom: spacing.xs,
  },
  client: {
    ...typeScale.bodyStrong,
  },
  meta: {
    ...typeScale.small,
    fontSize: 11,
    lineHeight: 14,
  },
  empty: {
    ...typeScale.small,
    paddingVertical: spacing.sm,
  },
});
