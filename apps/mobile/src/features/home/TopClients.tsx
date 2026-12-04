import { formatMoney } from '@invoxa/shared';
import { Ionicons } from '@expo/vector-icons';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Avatar } from '../../components/Avatar';
import { PressableScale } from '../../components/PressableScale';
import { radius, spacing, typeScale } from '../../theme/tokens';
import { useTheme } from '../../theme/ThemeProvider';

export interface TopClient {
  id: string;
  name: string;
  currency: string;
  /** Minor units they still owe, or have already paid when nothing is owed. */
  amount: number;
  kind: 'outstanding' | 'paid';
}

/**
 * The clients behind the numbers, as people: up to four cards with what each
 * one owes or has paid. Tapping opens that client.
 */
export function TopClients({
  clients,
  onOpen,
  language,
}: {
  clients: TopClient[];
  onOpen: (id: string) => void;
  language: string;
}) {
  const { colors } = useTheme();

  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.row}
      accessibilityLabel="Top clients"
    >
      {clients.map((client) => (
        <PressableScale
          key={client.id}
          onPress={() => onOpen(client.id)}
          scaleTo={0.97}
          accessibilityRole="button"
          accessibilityLabel={`${client.name}, ${formatMoney(client.amount, client.currency, language)} ${client.kind}`}
        >
          <View
            style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}
          >
            <Avatar name={client.name} size={36} />
            <Text style={[styles.name, { color: colors.text }]} numberOfLines={1}>
              {client.name}
            </Text>
            <Text style={[styles.amount, { color: colors.text }]} numberOfLines={1}>
              {formatMoney(client.amount, client.currency, language)}
            </Text>
            <Text style={[styles.kind, { color: colors.textMuted }]} numberOfLines={1}>
              {client.kind === 'outstanding' ? 'outstanding' : 'paid'}
            </Text>
          </View>
        </PressableScale>
      ))}
    </ScrollView>
  );
}

/** Shown instead of the row when the account has no clients at all yet. */
export function AddFirstClient({ onPress }: { onPress: () => void }) {
  const { colors } = useTheme();

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Add your first client"
      onPress={onPress}
      style={({ pressed }) => [
        styles.addCard,
        { borderColor: colors.border, backgroundColor: colors.surface, opacity: pressed ? 0.7 : 1 },
      ]}
    >
      <View style={[styles.addIcon, { backgroundColor: colors.neonSoft }]}>
        <Ionicons name="person-add-outline" size={16} color={colors.neonText} />
      </View>
      <Text style={[typeScale.small, styles.addText, { color: colors.text }]}>
        Add your first client
      </Text>
      <Ionicons name="arrow-forward" size={14} color={colors.textMuted} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    gap: spacing.sm,
    paddingRight: spacing.gutter,
  },
  card: {
    width: 116,
    borderWidth: 1,
    borderRadius: radius.card,
    padding: spacing.md,
    gap: 5,
  },
  name: {
    ...typeScale.small,
    fontFamily: 'Inter_600SemiBold',
    marginTop: 3,
  },
  amount: {
    ...typeScale.small,
    fontFamily: 'Manrope_600SemiBold',
    fontVariant: ['tabular-nums'],
  },
  kind: {
    ...typeScale.tiny,
    fontFamily: 'Inter_400Regular',
    letterSpacing: 0.2,
  },
  addCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    borderWidth: 1,
    borderRadius: radius.card,
    paddingHorizontal: spacing.lg,
    minHeight: 56,
  },
  addIcon: {
    width: 30,
    height: 30,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addText: {
    flex: 1,
  },
});
