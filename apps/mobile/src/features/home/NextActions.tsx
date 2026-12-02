import { StyleSheet, Text, View } from 'react-native';
import { PressableScale } from '../../components/PressableScale';
import { radius, spacing, typeScale } from '../../theme/tokens';
import { useTheme } from '../../theme/ThemeProvider';
import { Carousel } from './Carousel';

export interface NextActionItem {
  key: string;
  /** The sentence that makes the card worth reading. */
  message: string;
  /** An amount, already formatted, when the card is about one invoice. */
  amount?: string;
  actionLabel?: string;
  onAction?: () => void;
  /** Tapping the card itself: open the thing it is about. */
  onPress: () => void;
}

function NextCard({ item }: { item: NextActionItem }) {
  const { colors } = useTheme();

  return (
    <PressableScale
      onPress={item.onPress}
      scaleTo={0.98}
      accessibilityLabel={`${item.message}${item.amount ? `. ${item.amount}` : ''}${
        item.actionLabel ? `. ${item.actionLabel}` : ''
      }`}
      style={styles.host}
    >
      <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        <Text style={[styles.message, { color: colors.text }]} numberOfLines={2}>
          {item.message}
        </Text>
        <View style={styles.bottom}>
          {item.amount ? (
            <Text style={[styles.amount, { color: colors.text }]} numberOfLines={1}>
              {item.amount}
            </Text>
          ) : (
            <View style={[styles.dot, { backgroundColor: colors.neon }]} />
          )}
          {item.actionLabel && item.onAction ? (
            <PressableScale
              onPress={item.onAction}
              scaleTo={0.94}
              accessibilityLabel={item.actionLabel}
            >
              <View style={[styles.pill, { backgroundColor: colors.neonSoft }]}>
                <Text style={[styles.pillText, { color: colors.neonText }]} numberOfLines={1}>
                  {item.actionLabel}
                </Text>
              </View>
            </PressableScale>
          ) : null}
        </View>
      </View>
    </PressableScale>
  );
}

/**
 * What to do next, one card at a time: the sentence written from the data
 * first, then one card per invoice worth chasing with its own reminder button.
 */
export function NextActions({ items }: { items: NextActionItem[] }) {
  return (
    <Carousel
      pages={items.slice(0, 5).map((item) => (
        <NextCard key={item.key} item={item} />
      ))}
      height={96}
      accessibilityLabel="Next actions"
    />
  );
}

const styles = StyleSheet.create({
  host: {
    flex: 1,
  },
  card: {
    flex: 1,
    justifyContent: 'space-between',
    borderRadius: radius.card,
    borderWidth: 1,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    gap: spacing.xs,
  },
  message: {
    ...typeScale.body,
    fontSize: 14,
    lineHeight: 19,
  },
  bottom: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    minHeight: 26,
  },
  amount: {
    ...typeScale.bodyStrong,
    flexShrink: 1,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: radius.pill,
  },
  pill: {
    borderRadius: radius.pill,
    paddingHorizontal: spacing.md,
    paddingVertical: 5,
    maxWidth: 160,
  },
  pillText: {
    ...typeScale.small,
    fontSize: 12,
  },
});
