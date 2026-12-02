import { ScrollView, StyleSheet } from 'react-native';
import type { Ionicons } from '@expo/vector-icons';
import { QuickChip } from '../../components/QuickChip';
import { spacing } from '../../theme/tokens';

type IconName = React.ComponentProps<typeof Ionicons>['name'];

export interface QuickAction {
  key: string;
  icon: IconName;
  label: string;
  hint: string;
  onPress: () => void;
}

/**
 * The row of round actions. Only what the user's role can actually do appears
 * here, and a long press explains each one, so the row stays one line tall.
 */
export function QuickActions({ actions }: { actions: QuickAction[] }) {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.row}
      accessibilityLabel="Quick actions"
    >
      {actions.map((action) => (
        <QuickChip
          key={action.key}
          icon={action.icon}
          label={action.label}
          hint={action.hint}
          onPress={action.onPress}
        />
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  row: {
    gap: spacing.sm,
    paddingVertical: spacing.xs,
    paddingRight: spacing.sm,
  },
});
