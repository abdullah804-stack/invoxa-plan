import { formatMoney } from '@invoxa/shared';
import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Avatar } from '../../components/Avatar';
import { Money } from '../../components/Money';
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

function chunk<T>(items: T[], size: number): T[][] {
  const rows: T[][] = [];
  for (let index = 0; index < items.length; index += size) {
    rows.push(items.slice(index, index + size));
  }
  return rows;
}

function kindLabel(client: TopClient): string {
  return client.kind === 'outstanding' ? 'outstanding' : 'paid';
}

/** One client as a full-width row: who they are on the left, money on the right. */
function WideClientCard({
  client,
  language,
  onOpen,
}: {
  client: TopClient;
  language: string;
  onOpen: (id: string) => void;
}) {
  const { colors } = useTheme();

  return (
    <PressableScale
      onPress={() => onOpen(client.id)}
      scaleTo={0.98}
      accessibilityRole="button"
      accessibilityLabel={`${client.name}, ${formatMoney(client.amount, client.currency, language)} ${kindLabel(client)}`}
      style={styles.host}
    >
      <View style={[styles.wide, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        <Avatar name={client.name} size={38} />
        <View style={styles.wideCopy}>
          <Text style={[styles.wideName, { color: colors.text }]} numberOfLines={1}>
            {client.name}
          </Text>
          <Text style={[styles.kind, { color: colors.textMuted }]} numberOfLines={1}>
            {kindLabel(client)}
          </Text>
        </View>
        <Money
          amount={client.amount}
          currency={client.currency}
          size="sm"
          language={language}
          numberOfLines={1}
          style={styles.wideAmount}
        />
      </View>
    </PressableScale>
  );
}

/**
 * One client as a tile. The amount sits on its own line so a narrow tile never
 * has to fit a name and a number side by side.
 */
function ClientTile({
  client,
  language,
  compact,
  onOpen,
}: {
  client: TopClient;
  language: string;
  /** Three tiles in one row need slightly smaller type than two. */
  compact: boolean;
  onOpen: (id: string) => void;
}) {
  const { colors } = useTheme();

  return (
    <PressableScale
      onPress={() => onOpen(client.id)}
      scaleTo={0.97}
      accessibilityRole="button"
      accessibilityLabel={`${client.name}, ${formatMoney(client.amount, client.currency, language)} ${kindLabel(client)}`}
      style={styles.host}
    >
      <View
        style={[
          styles.tile,
          compact ? styles.tileCompact : null,
          { backgroundColor: colors.surface, borderColor: colors.border },
        ]}
      >
        <Avatar name={client.name} size={compact ? 30 : 34} />
        <View style={styles.tileCopy}>
          <Text
            style={[compact ? styles.tileNameCompact : styles.tileName, { color: colors.text }]}
            numberOfLines={1}
            ellipsizeMode="tail"
          >
            {client.name}
          </Text>
          <Money
            amount={client.amount}
            currency={client.currency}
            size="sm"
            language={language}
            numberOfLines={1}
            style={styles.tileAmount}
          />
          <Text style={[styles.kind, { color: colors.textMuted }]} numberOfLines={1}>
            {kindLabel(client)}
          </Text>
        </View>
      </View>
    </PressableScale>
  );
}

/**
 * The clients behind the numbers, as people: up to four cards with what each
 * one owes or has paid. The row adapts to how many there are — one wide card,
 * two or three equal cards, or a 2x2 grid — so there is never a half-empty row
 * and never a sideways scroll to find someone. Tapping opens that client.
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
  if (clients.length === 0) return null;

  if (clients.length === 1) {
    const client = clients[0] as TopClient;
    return <WideClientCard client={client} language={language} onOpen={onOpen} />;
  }

  const perRow = clients.length === 3 ? 3 : 2;
  const rows = chunk(clients.slice(0, 4), perRow);
  const compact = perRow === 3;

  return (
    <View style={styles.grid}>
      {rows.map((row, rowIndex) => (
        <View key={`row-${rowIndex}`} style={styles.gridRow}>
          {row.map((client) => (
            <View key={client.id} style={styles.gridCell}>
              <ClientTile client={client} language={language} compact={compact} onOpen={onOpen} />
            </View>
          ))}
        </View>
      ))}
    </View>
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
  host: {
    flex: 1,
    minWidth: 0,
  },
  wide: {
    minHeight: 64,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    borderWidth: 1,
    borderRadius: radius.card,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
  },
  wideCopy: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  wideName: {
    ...typeScale.bodyStrong,
  },
  wideAmount: {
    textAlign: 'right',
  },
  grid: {
    gap: spacing.sm,
  },
  gridRow: {
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: spacing.sm,
  },
  gridCell: {
    flex: 1,
    minWidth: 0,
  },
  tile: {
    flex: 1,
    borderWidth: 1,
    borderRadius: radius.card,
    padding: spacing.md,
    gap: spacing.sm,
  },
  tileCompact: {
    padding: spacing.sm + 2,
    gap: 6,
  },
  tileCopy: {
    minWidth: 0,
    gap: 1,
  },
  tileName: {
    ...typeScale.small,
    fontFamily: 'Inter_600SemiBold',
  },
  tileNameCompact: {
    ...typeScale.tiny,
    fontFamily: 'Inter_600SemiBold',
    fontSize: 12,
    lineHeight: 16,
  },
  tileAmount: {
    paddingTop: 1,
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
