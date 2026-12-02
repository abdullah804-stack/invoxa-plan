import { StyleSheet, View } from 'react-native';
import { FeatureTile } from '../../components/FeatureTile';
import { spacing } from '../../theme/tokens';

export interface GridTile {
  key: string;
  icon: React.ComponentProps<typeof FeatureTile>['icon'];
  title: string;
  value: string;
  hint?: string;
  badge?: string;
  onPress: () => void;
}

/**
 * Every corner of Invoxa in one grid, each tile carrying a live number so it is
 * worth glancing at before it is opened. Two columns, because a tile is a
 * destination, not a decoration.
 */
export function EverythingGrid({ tiles }: { tiles: GridTile[] }) {
  return (
    <View style={styles.grid}>
      {tiles.map((tile) => (
        <FeatureTile
          key={tile.key}
          icon={tile.icon}
          title={tile.title}
          value={tile.value}
          hint={tile.hint}
          badge={tile.badge}
          onPress={tile.onPress}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.md,
  },
});
