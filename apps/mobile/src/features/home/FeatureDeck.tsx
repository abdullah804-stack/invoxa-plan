import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { PressableScale } from '../../components/PressableScale';
import { radius, spacing, typeScale } from '../../theme/tokens';
import { useTheme } from '../../theme/ThemeProvider';
import { Carousel } from './Carousel';

type IconName = React.ComponentProps<typeof Ionicons>['name'];

export interface DeckItem {
  key: string;
  icon: IconName;
  title: string;
  value: string;
  hint?: string;
  badge?: string;
  onPress: () => void;
}

export interface DeckPage {
  key: string;
  /** Money, People, Smart, Data and business. */
  theme: string;
  /** Which page of this theme this is, when a theme needs more than four. */
  page: number;
  pages: number;
  items: DeckItem[];
  onAll?: () => void;
}

function DeckTile({ item }: { item: DeckItem }) {
  const { colors } = useTheme();

  return (
    <PressableScale
      onPress={item.onPress}
      scaleTo={0.96}
      accessibilityLabel={`${item.title}. ${item.value}${item.hint ? `. ${item.hint}` : ''}`}
      style={styles.tileHost}
    >
      <View style={[styles.tile, { backgroundColor: colors.surfaceMuted }]}>
        <View style={[styles.icon, { backgroundColor: colors.neonSoft }]}>
          <Ionicons name={item.icon} size={14} color={colors.neonText} />
        </View>
        <View style={styles.tileText}>
          <Text style={[styles.title, { color: colors.textMuted }]} numberOfLines={1}>
            {item.title}
          </Text>
          <Text style={[styles.value, { color: colors.text }]} numberOfLines={1}>
            {item.value}
          </Text>
        </View>
        {item.badge ? (
          <View style={[styles.badge, { backgroundColor: colors.neonSoft }]}>
            <Text style={[styles.badgeText, { color: colors.neonText }]} numberOfLines={1}>
              {item.badge}
            </Text>
          </View>
        ) : null}
      </View>
    </PressableScale>
  );
}

/** The fifth feature of a theme, as a full-width row under the grid. */
function DeckRow({ item }: { item: DeckItem }) {
  const { colors } = useTheme();

  return (
    <PressableScale
      onPress={item.onPress}
      scaleTo={0.98}
      accessibilityLabel={`${item.title}. ${item.value}${item.hint ? `. ${item.hint}` : ''}`}
    >
      <View style={[styles.row, { backgroundColor: colors.surfaceMuted }]}>
        <View style={[styles.icon, { backgroundColor: colors.neonSoft }]}>
          <Ionicons name={item.icon} size={14} color={colors.neonText} />
        </View>
        <Text style={[styles.rowTitle, { color: colors.textMuted }]} numberOfLines={1}>
          {item.title}
        </Text>
        <Text style={[styles.rowValue, { color: colors.text }]} numberOfLines={1}>
          {item.value}
        </Text>
        {item.badge ? (
          <View style={[styles.badge, { backgroundColor: colors.neonSoft }]}>
            <Text style={[styles.badgeText, { color: colors.neonText }]} numberOfLines={1}>
              {item.badge}
            </Text>
          </View>
        ) : null}
      </View>
    </PressableScale>
  );
}

function DeckCard({ page }: { page: DeckPage }) {
  const { colors } = useTheme();
  // Four tiles read best in a 2 by 2, and a fifth sits under them as a row, so
  // a theme with five features still needs no swipe to reach all of them.
  const gridItems = page.items.slice(0, 4);
  const extra = page.items[4];

  return (
    <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
      <View style={styles.head}>
        <Text style={[styles.theme, { color: colors.text }]} numberOfLines={1}>
          {page.theme}
          {page.pages > 1 ? (
            <Text style={[styles.pageCount, { color: colors.textMuted }]}>
              {'  '}
              {page.page}/{page.pages}
            </Text>
          ) : null}
        </Text>
        {page.onAll ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`All ${page.theme}`}
            onPress={page.onAll}
            hitSlop={10}
          >
            <Text style={[styles.all, { color: colors.neonText }]}>All</Text>
          </Pressable>
        ) : null}
      </View>

      <View style={styles.grid}>
        {gridItems.map((item) => (
          <DeckTile key={item.key} item={item} />
        ))}
      </View>

      {extra ? <DeckRow item={extra} /> : null}
    </View>
  );
}

/**
 * Every corner of Invoxa, one card per theme. A card holds four tiles with a
 * live number each, plus a fifth as a full-width row, which is what keeps the
 * Money theme's five features on one card. A theme with more than five still
 * carries on over a second page, and every card has an All link, so nothing
 * here depends on the swipe.
 */
export function FeatureDeck({ pages }: { pages: DeckPage[] }) {
  return (
    <Carousel
      pages={pages.map((page) => (
        <DeckCard key={page.key} page={page} />
      ))}
      height={206}
      accessibilityLabel="Features by theme"
    />
  );
}

const styles = StyleSheet.create({
  card: {
    flex: 1,
    borderRadius: radius.card,
    borderWidth: 1,
    padding: spacing.md,
    gap: spacing.xs,
  },
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    minHeight: 22,
  },
  theme: {
    ...typeScale.section,
    fontSize: 16,
    flexShrink: 1,
  },
  pageCount: {
    ...typeScale.tiny,
    fontSize: 10,
  },
  all: {
    ...typeScale.small,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    borderRadius: radius.md,
    paddingHorizontal: 8,
    height: 34,
  },
  rowTitle: {
    ...typeScale.eyebrow,
    fontSize: 9,
    letterSpacing: 0.8,
  },
  rowValue: {
    ...typeScale.small,
    fontSize: 12,
    flex: 1,
    textAlign: 'right',
  },
  tileHost: {
    flexBasis: '48%',
    flexGrow: 1,
  },
  tile: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: radius.md,
    paddingHorizontal: 8,
    paddingVertical: 8,
    minHeight: 52,
  },
  icon: {
    width: 24,
    height: 24,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tileText: {
    flex: 1,
    gap: 1,
  },
  title: {
    ...typeScale.eyebrow,
    fontSize: 9,
    letterSpacing: 0.8,
  },
  value: {
    ...typeScale.small,
    fontSize: 12,
  },
  badge: {
    borderRadius: radius.pill,
    paddingHorizontal: 5,
    paddingVertical: 1,
  },
  badgeText: {
    ...typeScale.tiny,
    fontSize: 9,
  },
});
