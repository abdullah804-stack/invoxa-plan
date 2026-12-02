import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { Ionicons as IoniconsType } from '@expo/vector-icons';
import { PressableScale } from '../../components/PressableScale';
import { radius, spacing, typeScale } from '../../theme/tokens';
import { useTheme } from '../../theme/ThemeProvider';

type IconName = React.ComponentProps<typeof IoniconsType>['name'];

export interface QuickAction {
  key: string;
  icon: IconName;
  label: string;
  hint: string;
  onPress: () => void;
}

/** A compact, two-column action grid: visible actions, no sideways scrolling. */
export function QuickActions({ actions }: { actions: QuickAction[] }) {
  const { colors } = useTheme();

  return (
    <View style={styles.grid} accessibilityLabel="Quick actions">
      {actions.map((action) => (
        <PressableScale
          key={action.key}
          onPress={action.onPress}
          scaleTo={0.98}
          accessibilityRole="button"
          accessibilityLabel={`${action.label}. ${action.hint}`}
          style={styles.item}
        >
          <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <View style={[styles.icon, { backgroundColor: colors.neonSoft }]}>
              <Ionicons name={action.icon} size={19} color={colors.neonText} />
            </View>
            <View style={styles.copy}>
              <Text style={[styles.label, { color: colors.text }]} numberOfLines={1}>{action.label}</Text>
              <Text style={[styles.hint, { color: colors.textMuted }]} numberOfLines={2}>{action.hint}</Text>
            </View>
            <Ionicons name="arrow-up-right" size={16} color={colors.textMuted} />
          </View>
        </PressableScale>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  item: { width: '48%', flexGrow: 1, flexBasis: '46%' },
  card: {
    minHeight: 76,
    borderWidth: 1,
    borderRadius: radius.lg,
    padding: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  icon: { width: 36, height: 36, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center' },
  copy: { flex: 1, gap: 2 },
  label: { ...typeScale.small, fontSize: 13 },
  hint: { ...typeScale.tiny, fontFamily: undefined, fontSize: 10, lineHeight: 14 },
});
