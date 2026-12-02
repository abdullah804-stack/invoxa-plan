import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, Text, View } from 'react-native';
import { Avatar } from '../../components/Avatar';
import { PressableScale } from '../../components/PressableScale';
import { radius, spacing, typeScale } from '../../theme/tokens';
import { useTheme } from '../../theme/ThemeProvider';

/**
 * The top of Home: who you are, which business is open, what day it is, and one
 * way into Ask your books. The avatar is the business switcher and profile in
 * one tap, which is where people look for it.
 */
export function HomeHeader({
  firstName,
  businessName,
  logoUri,
  dateLabel,
  onAvatarPress,
  onAsk,
  canAsk,
}: {
  firstName: string;
  businessName: string;
  logoUri?: string | null;
  dateLabel: string;
  onAvatarPress: () => void;
  onAsk: () => void;
  canAsk: boolean;
}) {
  const { colors } = useTheme();

  return (
    <View style={styles.row}>
      <PressableScale
        onPress={onAvatarPress}
        scaleTo={0.94}
        accessibilityLabel={`${businessName}. Switch business or open your profile`}
      >
        <Avatar name={businessName} uri={logoUri} size={48} tone="solid" />
      </PressableScale>
      <View style={styles.text}>
        <Text style={[typeScale.small, { color: colors.textMuted }]} numberOfLines={1}>
          {dateLabel}
        </Text>
        <Text style={[styles.name, { color: colors.text }]} numberOfLines={1}>
          {firstName}
        </Text>
        <Text style={[typeScale.small, { color: colors.textMuted }]} numberOfLines={1}>
          {businessName}
        </Text>
      </View>
      {canAsk ? (
        <PressableScale
          onPress={onAsk}
          scaleTo={0.92}
          accessibilityLabel="Ask your books"
          style={styles.ask}
        >
          <View
            style={[
              styles.askCircle,
              { backgroundColor: colors.neonSoft, borderColor: colors.neon },
            ]}
          >
            <Ionicons name="sparkles" size={18} color={colors.neonText} />
          </View>
        </PressableScale>
      ) : null}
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
  },
  name: {
    ...typeScale.title,
    marginVertical: -1,
  },
  ask: {
    width: 44,
    height: 44,
  },
  askCircle: {
    width: 44,
    height: 44,
    borderRadius: radius.pill,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
