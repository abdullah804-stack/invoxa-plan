import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, Text, View } from 'react-native';
import { PressableScale } from '../../components/PressableScale';
import { SectionHeader } from '../../components/SectionHeader';
import { radius, spacing, typeScale } from '../../theme/tokens';
import { useTheme } from '../../theme/ThemeProvider';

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
  theme: string;
  page: number;
  pages: number;
  items: DeckItem[];
  onAll?: () => void;
}

function DeckTile({ item }: { item: DeckItem }) {
  const { colors } = useTheme();
  return (
    <PressableScale onPress={item.onPress} scaleTo={0.98}
      accessibilityRole="button"
      accessibilityLabel={`${item.title}. ${item.value}${item.hint ? `. ${item.hint}` : ''}`}
      style={styles.tileHost}>
      <View style={[styles.tile, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        <View style={[styles.icon, { backgroundColor: colors.neonSoft }]}>
          <Ionicons name={item.icon} size={17} color={colors.neonText} />
        </View>
        <View style={styles.copy}>
          <Text style={[styles.title, { color: colors.text }]} numberOfLines={1}>{item.title}</Text>
          <Text style={[styles.value, { color: colors.textMuted }]} numberOfLines={1}>{item.value}</Text>
        </View>
        {item.badge ? <View style={[styles.badge, { backgroundColor: colors.neonSoft }]}>
          <Text style={[styles.badgeText, { color: colors.neonText }]}>{item.badge}</Text>
        </View> : null}
      </View>
    </PressableScale>
  );
}

/** All tool categories are shown in a normal vertical flow; nothing is hidden in a swipe deck. */
export function FeatureDeck({ pages }: { pages: DeckPage[] }) {
  if (pages.length === 0) return null;
  return (
    <View style={styles.section}>
      <SectionHeader title="Your workspace" meta="TOOLS" />
      {pages.map((page) => (
        <View key={page.key} style={styles.group}>
          <View style={styles.groupHead}>
            <Text style={styles.groupTitle}>{page.theme}</Text>
            {page.onAll ? <Text style={styles.groupCount}>{page.items.length} tools</Text> : null}
          </View>
          <View style={styles.grid}>
            {page.items.map((item) => <DeckTile key={item.key} item={item} />)}
          </View>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: spacing.md },
  group: { gap: spacing.sm },
  groupHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  groupTitle: { ...typeScale.bodyStrong },
  groupCount: { ...typeScale.tiny, color: '#888888' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  tileHost: { width: '48%', flexGrow: 1, flexBasis: '46%' },
  tile: {
    minHeight: 70, borderRadius: radius.lg, borderWidth: 1,
    padding: spacing.sm, flexDirection: 'row', alignItems: 'center', gap: spacing.sm,
  },
  icon: { width: 34, height: 34, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center' },
  copy: { flex: 1, gap: 2 },
  title: { ...typeScale.small, fontSize: 12 },
  value: { ...typeScale.tiny, fontSize: 10 },
  badge: { borderRadius: radius.pill, paddingHorizontal: 6, paddingVertical: 2 },
  badgeText: { ...typeScale.tiny, fontSize: 9 },
});
