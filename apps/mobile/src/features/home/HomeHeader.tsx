import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, Text, View } from 'react-native';
import { Avatar } from '../../components/Avatar';
import { PressableScale } from '../../components/PressableScale';
import { radius, spacing, typeScale } from '../../theme/tokens';
import { useTheme } from '../../theme/ThemeProvider';

/**
 * The top of Home: one quiet bar with the business (the avatar opens the
 * switcher) and the date, then the greeting on its own full-width lines so a
 * long name never has to truncate beside it. Ask your books sits in the bar.
 */
export function HomeHeader({
  greeting,
  firstName,
  businessName,
  logoUri,
  dateLabel,
  onAvatarPress,
  onAsk,
  canAsk,
}: {
  /** "Good morning," — the part that changes with the clock. */
  greeting: string;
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
    <View style={styles.host}>
      <View style={styles.bar}>
        <PressableScale
          onPress={onAvatarPress}
          scaleTo={0.94}
          accessibilityLabel={`${businessName}. Switch business or open your profile`}
        >
          <Avatar name={businessName} uri={logoUri} size={44} tone="solid" />
        </PressableScale>
        <View style={styles.meta}>
          <Text
            style={[typeScale.tiny, styles.date, { color: colors.textMuted }]}
            numberOfLines={1}
          >
            {dateLabel}
          </Text>
          <Text style={[typeScale.small, { color: colors.text }]} numberOfLines={1}>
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
              <Ionicons name="sparkles" size={17} color={colors.neonText} />
            </View>
          </PressableScale>
        ) : null}
      </View>

      <View style={styles.greeting}>
        <Text style={[styles.lead, { color: colors.textMuted }]}>{greeting}</Text>
        <Text
          accessibilityRole="header"
          style={[styles.name, { color: colors.text }]}
          numberOfLines={2}
        >
          {firstName}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  host: {
    gap: spacing.lg,
  },
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  meta: {
    flex: 1,
    gap: 2,
  },
  date: {
    fontFamily: 'Inter_400Regular',
    letterSpacing: 0.2,
  },
  ask: {
    width: 42,
    height: 42,
  },
  askCircle: {
    width: 42,
    height: 42,
    borderRadius: radius.pill,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  greeting: {
    gap: 2,
  },
  lead: {
    ...typeScale.section,
    fontSize: 17,
    lineHeight: 22,
  },
  name: {
    ...typeScale.title,
    fontSize: 30,
    lineHeight: 36,
  },
});
