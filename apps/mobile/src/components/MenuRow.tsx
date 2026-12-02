import { Ionicons } from '@expo/vector-icons';
import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { spacing, typeScale } from '../theme/tokens';
import { useTheme } from '../theme/ThemeProvider';
import { Card } from './Card';
import { IconTile } from './IconTile';
import { PressableScale } from './PressableScale';

type IconName = React.ComponentProps<typeof Ionicons>['name'];

/**
 * A settings row: what it is, its current value, and a chevron when it opens a
 * page. The value is the point: More shows the state of everything without
 * making anyone open a sub-page to find out.
 */
export function MenuRow({
  icon,
  title,
  subtitle,
  value,
  onPress,
  right,
  danger = false,
}: {
  icon?: IconName;
  title: string;
  subtitle?: string;
  value?: string;
  onPress?: () => void;
  right?: ReactNode;
  danger?: boolean;
}) {
  const { colors } = useTheme();

  const body = (
    <View style={[styles.row, right ? styles.rowWithRight : null]}>
      {icon ? <IconTile name={icon} size={34} /> : null}
      <View style={styles.text}>
        <Text
          style={[styles.title, { color: danger ? colors.danger : colors.text }]}
          numberOfLines={1}
        >
          {title}
        </Text>
        {subtitle ? (
          <Text style={[styles.subtitle, { color: colors.textMuted }]} numberOfLines={2}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      {right ?? null}
      {value ? (
        <Text style={[styles.value, { color: colors.textMuted }]} numberOfLines={1}>
          {value}
        </Text>
      ) : null}
      {onPress && !right ? (
        <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
      ) : null}
    </View>
  );

  if (!onPress) return body;

  return (
    <PressableScale
      onPress={onPress}
      scaleTo={0.99}
      accessibilityLabel={[title, value, subtitle].filter(Boolean).join('. ')}
    >
      {body}
    </PressableScale>
  );
}

/** A titled group of rows, so no page is one long undifferentiated scroll. */
export function MenuGroup({
  title,
  rows,
  footer,
}: {
  title: string;
  rows: ReactNode;
  footer?: string;
}) {
  const { colors } = useTheme();

  return (
    <View style={styles.group}>
      <Text style={[typeScale.eyebrow, { color: colors.textMuted }]}>{title}</Text>
      <Card padded={false} style={styles.card}>
        {rows}
      </Card>
      {footer ? <Text style={[styles.footer, { color: colors.textMuted }]}>{footer}</Text> : null}
    </View>
  );
}

/** The hairline between two rows in the same group. */
export function MenuDivider() {
  const { colors } = useTheme();
  return <View style={[styles.divider, { backgroundColor: colors.border }]} />;
}

const styles = StyleSheet.create({
  group: {
    gap: spacing.sm,
  },
  card: {
    gap: 0,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    minHeight: 58,
  },
  rowWithRight: {
    minHeight: 56,
  },
  text: {
    flex: 1,
    gap: 1,
  },
  title: {
    ...typeScale.bodyStrong,
  },
  subtitle: {
    ...typeScale.small,
  },
  value: {
    ...typeScale.small,
    maxWidth: 110,
    textAlign: 'right',
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    marginLeft: spacing.md,
  },
  footer: {
    ...typeScale.small,
    paddingHorizontal: spacing.xs,
  },
});
