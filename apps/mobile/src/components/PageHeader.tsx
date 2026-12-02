import type { ReactNode } from 'react';
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { spacing, typeScale } from '../theme/tokens';
import { useTheme } from '../theme/ThemeProvider';
import { IconTile } from './IconTile';

type IconName = React.ComponentProps<typeof IconTile>['name'];

/**
 * One header shape for every page: a hairline eyebrow, a tight title, an
 * optional warm line under it and one context action on the right. Keeping it
 * in one place is what makes the screens feel like one product.
 */
export function PageHeader({
  eyebrow,
  title,
  subtitle,
  icon,
  action,
  style,
}: {
  eyebrow: string;
  title: string;
  /** One sentence of context, in plain words. */
  subtitle?: string;
  icon?: IconName;
  action?: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const { colors } = useTheme();

  return (
    <View style={[styles.row, style]}>
      {icon ? <IconTile name={icon} size={42} /> : null}
      <View style={styles.text}>
        <Text style={[typeScale.eyebrow, { color: colors.textMuted }]} numberOfLines={1}>
          {eyebrow}
        </Text>
        <Text style={[styles.title, { color: colors.text }]} numberOfLines={1}>
          {title}
        </Text>
        {subtitle ? (
          <Text style={[styles.subtitle, { color: colors.textMuted }]} numberOfLines={2}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      {action ? <View style={styles.action}>{action}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  text: {
    flex: 1,
    gap: 1,
  },
  title: {
    ...typeScale.title,
  },
  subtitle: {
    ...typeScale.small,
    marginTop: 2,
  },
  action: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
});
