import { formatMoney } from '@invoxa/shared';
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useClients, useCreateDocument } from '../src/api/hooks';
import { usePriceMemory } from '../src/api/priceMemory';
import { Button } from '../src/components/Button';
import { Card } from '../src/components/Card';
import { Monogram } from '../src/components/Monogram';
import { Screen } from '../src/components/Screen';
import { Skeleton, SkeletonRows } from '../src/components/Skeleton';
import { EmptyState } from '../src/components/States';
import { TextField } from '../src/components/TextField';
import { errorMessage } from '../src/lib/errors';
import { amountToInput, parseAmountToMinor } from '../src/lib/money';
import { radius, spacing, typeScale } from '../src/theme/tokens';
import { useTheme } from '../src/theme/ThemeProvider';

interface Row {
  description: string;
  quantity: number;
  unit?: string;
  usualPrice: number;
  priceInput: string;
}

/** A price this far under the usual one is probably a typo, not a discount. */
const LOW_PRICE_RATIO = 0.7;

/**
 * The 30-second invoice: take the client's remembered lines and prices, confirm
 * them, and open the normal editor. Nothing is issued here, so the usual review
 * still happens before a number is assigned.
 */
export default function QuickInvoiceScreen() {
  const { colors } = useTheme();
  const router = useRouter();
  const params = useLocalSearchParams<{ clientId?: string; clientName?: string }>();
  const routeClientId = typeof params.clientId === 'string' ? params.clientId : undefined;
  const routeClientName = typeof params.clientName === 'string' ? params.clientName : undefined;
  // Without a client from the route, the screen starts as a short picker so the
  // feature is reachable from Home instead of only from one client's page.
  const [pickedId, setPickedId] = useState<string | undefined>(routeClientId);
  const [pickedName, setPickedName] = useState<string | undefined>(routeClientName);

  const clients = useClients({ archived: 'false', limit: 50 });
  const memory = usePriceMemory(pickedId);
  const create = useCreateDocument();
  const [rows, setRows] = useState<Row[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!memory.data) return;
    setRows(
      memory.data.lines.map((line) => ({
        description: line.description,
        quantity: line.quantity,
        ...(line.unit ? { unit: line.unit } : {}),
        usualPrice: line.usualPrice,
        priceInput: amountToInput(line.lastPrice, memory.data.currency),
      })),
    );
  }, [memory.data]);

  const currency = memory.data?.currency ?? 'USD';
  const clientName = pickedName ?? memory.data?.clientName ?? routeClientName ?? 'this client';

  const setPrice = (index: number, value: string) => {
    setRows((current) =>
      current.map((row, position) => (position === index ? { ...row, priceInput: value } : row)),
    );
  };

  const lowPriceFor = (row: Row): number | null => {
    const price = parseAmountToMinor(row.priceInput, currency);
    if (price === null || row.usualPrice <= 0) return null;
    return price < Math.round(row.usualPrice * LOW_PRICE_RATIO) ? row.usualPrice : null;
  };

  const createDraft = async () => {
    setError(null);
    if (!pickedId) {
      setError('Choose a client first.');
      return;
    }
    if (rows.length === 0) {
      setError('There are no past lines to repeat for this client yet.');
      return;
    }

    const items: {
      description: string;
      quantity: number;
      unitPrice: number;
      unit?: string;
    }[] = [];
    for (const row of rows) {
      const unitPrice = parseAmountToMinor(row.priceInput, currency);
      if (unitPrice === null) {
        setError(`Check the price for ${row.description}.`);
        return;
      }
      items.push({
        description: row.description,
        quantity: row.quantity,
        unitPrice,
        ...(row.unit ? { unit: row.unit } : {}),
      });
    }

    try {
      const created = await create.mutateAsync({
        clientUuid: `quick-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
        docType: 'invoice',
        items,
        currency,
        taxRateBp: 0,
        taxMode: 'added',
        clientId: pickedId,
        source: 'manual',
      });
      router.replace(`/document/new?id=${created.document.id}`);
    } catch (caught) {
      setError(errorMessage(caught));
    }
  };

  return (
    <Screen edges={['top', 'bottom', 'left', 'right']}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <ScrollView
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
          automaticallyAdjustKeyboardInsets
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.topBar}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Close"
              onPress={() => router.back()}
              hitSlop={12}
            >
              <Ionicons name="close" size={24} color={colors.text} />
            </Pressable>
            <Text style={[styles.title, { color: colors.text }]} numberOfLines={1}>
              {pickedId ? `Repeat for ${clientName}` : 'Repeat an invoice'}
            </Text>
            <View style={styles.topSpacer} />
          </View>

          {!pickedId ? (
            <>
              <Text style={[styles.intro, { color: colors.textMuted }]}>
                Pick a client. Invoxa fills the draft from the lines and prices on their recent
                invoices, so you only check and go.
              </Text>

              {clients.isLoading ? (
                <SkeletonRows rows={4} />
              ) : clients.isError ? (
                <Text style={[styles.note, { color: colors.danger }]}>
                  {errorMessage(clients.error)}
                </Text>
              ) : (clients.data?.clients ?? []).length === 0 ? (
                <EmptyState
                  icon="repeat-outline"
                  title="No clients yet"
                  message="Create a client and send a first invoice. After that, repeating one takes seconds."
                />
              ) : (
                <Card style={styles.listCard}>
                  {(clients.data?.clients ?? []).map((client, index) => (
                    <View
                      key={client.id}
                      style={[
                        index > 0 ? [styles.separator, { borderTopColor: colors.border }] : null,
                      ]}
                    >
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`Repeat an invoice for ${client.name}`}
                        onPress={() => {
                          setPickedId(client.id);
                          setPickedName(client.name);
                          setRows([]);
                          setError(null);
                        }}
                        style={({ pressed }) => [styles.clientRow, pressed ? styles.pressed : null]}
                      >
                        <Monogram name={client.name} size={34} tone="soft" />
                        <Text style={[styles.clientName, { color: colors.text }]} numberOfLines={1}>
                          {client.name}
                        </Text>
                        <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
                      </Pressable>
                    </View>
                  ))}
                </Card>
              )}
            </>
          ) : memory.isLoading ? (
            <View style={styles.loading}>
              <Skeleton height={72} />
              <Skeleton height={72} />
              <Skeleton height={52} />
            </View>
          ) : memory.isError ? (
            <Text style={[styles.note, { color: colors.danger }]}>
              {errorMessage(memory.error)}
            </Text>
          ) : (
            <>
              <Text style={[styles.intro, { color: colors.textMuted }]}>
                Remembered from {memory.data?.invoiceCount ?? 0} invoice
                {memory.data?.invoiceCount === 1 ? '' : 's'}. Change a price if it has moved; a
                price far below your usual is flagged before you continue.
              </Text>

              {!routeClientId ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Choose a different client"
                  onPress={() => {
                    setPickedId(undefined);
                    setPickedName(undefined);
                    setRows([]);
                    setError(null);
                  }}
                  hitSlop={8}
                  style={styles.changeRow}
                >
                  <Ionicons name="swap-horizontal" size={14} color={colors.textMuted} />
                  <Text style={[styles.footnote, { color: colors.textMuted }]}>Change client</Text>
                </Pressable>
              ) : null}

              {rows.length === 0 ? (
                <View style={[styles.empty, { borderColor: colors.border }]}>
                  <Text style={[styles.note, { color: colors.textMuted }]}>
                    No issued invoices for this client yet, so there is nothing to remember. Create
                    the first one as usual.
                  </Text>
                </View>
              ) : (
                rows.map((row, index) => {
                  const low = lowPriceFor(row);
                  return (
                    <TextField
                      key={`${row.description}-${index}`}
                      label={`${row.description} × ${row.quantity}${row.unit ? ` ${row.unit}` : ''}`}
                      value={row.priceInput}
                      onChangeText={(value) => setPrice(index, value)}
                      keyboardType="decimal-pad"
                      hint={`Usual ${formatMoney(row.usualPrice, currency)}`}
                      error={
                        low !== null
                          ? `Far below your usual ${formatMoney(low, currency)}`
                          : undefined
                      }
                    />
                  );
                })
              )}

              {error ? (
                <View style={[styles.errorBox, { backgroundColor: colors.dangerSoft }]}>
                  <Text style={[styles.errorText, { color: colors.danger }]}>{error}</Text>
                </View>
              ) : null}

              <Button
                title="Create draft"
                onPress={() => void createDraft()}
                loading={create.isPending}
                disabled={rows.length === 0}
              />

              <Text style={[styles.footnote, { color: colors.textMuted }]}>
                Opens the normal editor, so you can still add lines, tax and a due date before
                issuing.
              </Text>
            </>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  content: {
    padding: spacing.xl,
    gap: spacing.md,
    paddingBottom: spacing.xxl,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  topSpacer: {
    width: 24,
  },
  title: {
    ...typeScale.section,
    flex: 1,
    textAlign: 'center',
  },
  intro: {
    ...typeScale.body,
  },
  note: {
    ...typeScale.body,
  },
  loading: {
    gap: spacing.md,
  },
  empty: {
    borderWidth: 1,
    borderRadius: radius.lg,
    padding: spacing.lg,
  },
  errorBox: {
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  errorText: {
    ...typeScale.small,
  },
  footnote: {
    ...typeScale.small,
    textAlign: 'center',
  },
  listCard: {
    padding: 0,
    overflow: 'hidden',
  },
  clientRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
  },
  clientName: {
    ...typeScale.bodyStrong,
    flex: 1,
  },
  separator: {
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  changeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
  },
  pressed: {
    opacity: 0.7,
  },
});
