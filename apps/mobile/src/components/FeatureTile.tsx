import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, Text, View } from 'react-native';
import { radius, spacing, typeScale } from '../theme/tokens';
import { useTheme } from '../theme/ThemeProvider';
import { PressableScale } from './PressableScale';

type IconName = React.ComponentProps<typeof Ionicons>['name'];

/**
 * One square of the Everything grid: an icon, a name and a live number, so the
 * tile is useful before it is opened. A badge marks something that needs the
 * owner (overdue money, a running timer).
 */
export function FeatureTile({
  icon,
  title,
  value,
  hint,
  badge,
  onPress,
}: {
  icon: IconName;
  title: string;
  value: string;
  hint?: string;
  badge?: string;
  onPress: () => void;
}) {
  const { colors } = useTheme();

  return (
    <PressableScale
      onPress={onPress}
      scaleTo={0.96}
      accessibilityLabel={`${title}. ${value}${hint ? `. ${hint}` : ''}`}
      style={styles.host}
    >
      <View style={[styles.tile, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        <View style={styles.top}>
          <View style={[styles.icon, { backgroundColor: colors.neonSoft }]}>
            <Ionicons name={icon} size={16} color={colors.neonText} />
          </View>
          {badge ? (
            <View style={[styles.badge, { backgroundColor: colors.neonSoft }]}>
              <Text style={[styles.badgeText, { color: colors.neonText }]} numberOfLines={1}>
                {badge}
              </Text>
            </View>
          ) : null}
        </View>
        <Text style={[styles.title, { color: colors.textMuted }]} numberOfLines={1}>
          {title}
        </Text>
        <Text style={[styles.value, { color: colors.text }]} numberOfLines={1}>
          {value}
        </Text>
        {hint ? (
          <Text style={[styles.hint, { color: colors.textMuted }]} numberOfLines={1}>
            {hint}
          </Text>
        ) : null}
      </View>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  host: {
    flexBasis: '48%',
    flexGrow: 1,
  },
  tile: {
    borderRadius: radius.card,
    borderWidth: 1,
    padding: spacing.md,
    gap: 3,
    minHeight: 104,
  },
  top: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.xs,
    marginBottom: spacing.xs,
  },
  icon: {
    width: 30,
    height: 30,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badge: {
    borderRadius: radius.pill,
    paddingHorizontal: 6,
    paddingVertical: 2,
    flexShrink: 1,
  },
  badgeText: {
    ...typeScale.tiny,
    letterSpacing: 0.2,
  },
  title: {
    ...typeScale.eyebrow,
    letterSpacing: 0.8,
  },
  value: {
    ...typeScale.section,
  },
  hint: {
    ...typeScale.small,
    fontSize: 11,
    lineHeight: 14,
  },
});
