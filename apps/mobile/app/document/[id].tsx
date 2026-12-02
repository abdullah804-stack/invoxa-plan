import {
  buildReminderMessage,
  can,
  canTransition,
  computeTotals,
  daysBetween,
  DOCUMENT_TITLES,
  formatDate,
  formatMoney,
  lateFeeAmount,
  mailtoUrl,
  whatsappShareUrl,
  type StoredDocumentStatus,
} from '@invoxa/shared';
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Linking,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {
  useApplyLateFee,
  useDeleteDocument,
  useDocument,
  useDuplicateDocument,
  useIssueDocument,
  useProfile,
  useRecordPayment,
  useSetDocumentStatus,
} from '../../src/api/hooks';
import { useSession } from '../../src/auth/SessionProvider';
import { Button } from '../../src/components/Button';
import { Card } from '../../src/components/Card';
import { Confetti } from '../../src/components/Confetti';
import { FilterChip } from '../../src/components/FilterChip';
import { Screen } from '../../src/components/Screen';
import { Sheet } from '../../src/components/Sheet';
import { Skeleton } from '../../src/components/Skeleton';
import { StatusPill } from '../../src/components/StatusPill';
import { StickyActionBar } from '../../src/components/StickyActionBar';
import { TextField } from '../../src/components/TextField';
import { useToast } from '../../src/components/Toast';
import { TotalsBlock } from '../../src/components/TotalsBlock';
import { errorMessage } from '../../src/lib/errors';
import type { PaymentMethod } from '../../src/api/types';
import { amountToInput, parseAmountToMinor } from '../../src/lib/money';
import { useAfterTransition } from '../../src/lib/useAfterTransition';
import { radius, spacing, typeScale } from '../../src/theme/tokens';
import { useTheme } from '../../src/theme/ThemeProvider';

const METHODS: { value: PaymentMethod; label: string }[] = [
  { value: 'cash', label: 'Cash' },
  { value: 'bank_transfer', label: 'Bank transfer' },
  { value: 'card', label: 'Card' },
  { value: 'mobile_money', label: 'Mobile money' },
  { value: 'cheque', label: 'Cheque' },
  { value: 'other', label: 'Other' },
];

const METHOD_LABELS: Record<string, string> = Object.fromEntries(
  METHODS.map((method) => [method.value, method.label]),
);

export default function DocumentDetailScreen() {
  const { colors } = useTheme();
  const router = useRouter();
  const { activeRole } = useSession();
  // The line items and totals are the heaviest part of this page: the header,
  // the client and the dates draw during the push, the rest lands right after.
  const ready = useAfterTransition();
  const params = useLocalSearchParams<{ id?: string }>();
  const id = typeof params.id === 'string' ? params.id : undefined;

  const documentQuery = useDocument(id);
  const issue = useIssueDocument();
  const recordPayment = useRecordPayment();
  const toast = useToast();
  const [celebrate, setCelebrate] = useState(false);
  const statusChange = useSetDocumentStatus();
  const duplicate = useDuplicateDocument();
  const removeDocument = useDeleteDocument();
  const applyLateFee = useApplyLateFee();
  const profile = useProfile();
  const lateFeeRule = profile.data?.business.lateFee;

  const [notice, setNotice] = useState<string | null>(null);
  const [paymentOpen, setPaymentOpen] = useState(false);
  const [reminderOpen, setReminderOpen] = useState(false);
  const [reminderText, setReminderText] = useState('');
  const [reminderSubject, setReminderSubject] = useState('');
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState<PaymentMethod>('bank_transfer');
  const [reference, setReference] = useState('');
  const [note, setNote] = useState('');
  const [amountError, setAmountError] = useState<string | null>(null);

  const document = documentQuery.data?.document;
  const status = document?.status;

  const canRecordPayment = activeRole ? can(activeRole, 'payments:write') : false;
  const canIssue = activeRole ? can(activeRole, 'documents:issue') : false;
  const canDuplicate = activeRole ? can(activeRole, 'documents:duplicate') : false;
  const canVoid = activeRole ? can(activeRole, 'documents:void') : false;
  const canEdit = activeRole ? can(activeRole, 'drafts:create') : false;
  const canApplyLateFee = activeRole ? can(activeRole, 'lateFee:apply') : false;

  // Line nets come from the same shared totals function the server uses.
  const lineNets = useMemo(() => {
    if (!document) return [];
    try {
      return computeTotals({
        items: document.items.map((item) => ({
          quantity: item.quantity,
          unitPrice: item.unitPrice,
          discountBp: item.discountBp ?? 0,
        })),
        discount: document.discount,
        taxRateBp: document.taxRateBp,
        taxMode: document.taxMode,
      }).lines;
    } catch {
      return [];
    }
  }, [document]);

  const hasLateFee = Boolean(
    document?.adjustments.some((adjustment) => adjustment.type === 'late_fee'),
  );
  const lateFeePreview =
    document && lateFeeRule
      ? lateFeeAmount({ type: lateFeeRule.type, value: lateFeeRule.value }, document.totals.balance)
      : 0;

  const addLateFee = () => {
    if (!document) return;
    Alert.alert(
      'Add a late fee?',
      `${formatMoney(lateFeePreview, document.currency)} will be added to what the client owes. This can only be done once.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Add fee',
          onPress: () =>
            applyLateFee.mutate(document.id, {
              onSuccess: (result) =>
                setNotice(`Late fee of ${formatMoney(result.amount, document.currency)} added.`),
              onError: (error) => setNotice(errorMessage(error)),
            }),
        },
      ],
    );
  };

  const openPayment = () => {
    if (!document) return;
    setAmount(amountToInput(document.totals.balance, document.currency));
    setMethod('bank_transfer');
    setReference('');
    setNote('');
    setAmountError(null);
    setPaymentOpen(true);
  };

  const submitPayment = () => {
    if (!document) return;
    const minor = parseAmountToMinor(amount, document.currency);
    if (minor === null || minor <= 0) {
      setAmountError('Enter an amount greater than zero');
      return;
    }
    if (minor > document.totals.balance) {
      setAmountError('That is more than the balance due');
      return;
    }
    setAmountError(null);
    recordPayment.mutate(
      {
        id: document.id,
        input: {
          amount: minor,
          method,
          ...(reference.trim() ? { reference: reference.trim() } : {}),
          ...(note.trim() ? { note: note.trim() } : {}),
        },
      },
      {
        onSuccess: () => {
          setPaymentOpen(false);
          setNotice('Payment recorded.');
          // The one moment worth a burst: money actually arrived.
          setCelebrate(true);
          toast.show({ message: 'Payment recorded. That is money in the bank.' });
        },
        onError: (error) => setAmountError(errorMessage(error)),
      },
    );
  };

  const changeStatus = (next: 'sent' | 'paid' | 'void', message: string) => {
    if (!document) return;
    statusChange.mutate(
      { id: document.id, status: next },
      {
        onSuccess: () => setNotice(message),
        onError: (error) => setNotice(errorMessage(error)),
      },
    );
  };

  const confirmVoid = () => {
    Alert.alert(
      'Void this document?',
      'A void document keeps its number and stays in your records. It cannot be unvoided.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Void',
          style: 'destructive',
          onPress: () => changeStatus('void', 'Document voided. Its number is never reused.'),
        },
      ],
    );
  };

  const confirmDelete = () => {
    if (!document) return;
    Alert.alert('Delete draft?', 'Drafts are the only documents that can be deleted.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          removeDocument.mutate(document.id, {
            onSuccess: () => router.back(),
            onError: (error) => setNotice(errorMessage(error)),
          });
        },
      },
    ]);
  };

  const duplicateDocument = () => {
    if (!document) return;
    duplicate.mutate(document.id, {
      onSuccess: (result) => router.push(`/document/${result.document.id}`),
      onError: (error) => setNotice(errorMessage(error)),
    });
  };

  const issueDocument = () => {
    if (!document) return;
    issue.mutate(
      { id: document.id, ...(document.dueDate ? { dueDate: document.dueDate } : {}) },
      {
        onSuccess: (result) =>
          setNotice(`Issued as ${result.document.number ?? 'a numbered document'}.`),
        onError: (error) => setNotice(errorMessage(error)),
      },
    );
  };

  const canShow = (from: StoredDocumentStatus | undefined, to: 'sent' | 'paid' | 'void') =>
    from ? canTransition(from, to) : false;

  /** The reminder is text the user can edit; Invoxa never sends it itself. */
  const openReminder = () => {
    if (!document) return;
    const today = new Date().toISOString().slice(0, 10);
    const message = buildReminderMessage({
      clientName: document.clientSnapshot?.name ?? document.clientName,
      businessName: profile.data?.business.name ?? 'Your business',
      number: document.number,
      amount: document.totals.balance,
      currency: document.currency,
      dueDate: document.dueDate,
      daysUntilDue: document.dueDate ? daysBetween(today, document.dueDate) : 0,
      language: profile.data?.business.language,
    });
    setReminderSubject(message.subject);
    setReminderText(message.body);
    setReminderOpen(true);
  };

  const shareReminder = () => {
    void Share.share({
      message: reminderText,
      ...(reminderSubject ? { title: reminderSubject } : {}),
    });
  };

  const subtotalLine = (index: number) => {
    const line = lineNets[index];
    if (!line) return '';
    const quantity = String(line.quantity);
    return `${quantity} × ${formatMoney(line.unitPrice, document?.currency ?? 'USD')}`;
  };

  return (
    <Screen edges={['top', 'left', 'right']}>
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={documentQuery.isRefetching}
            onRefresh={() => void documentQuery.refetch()}
            tintColor={colors.neon}
            colors={[colors.neon]}
          />
        }
      >
        <View style={styles.topBar}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Back"
            onPress={() => (router.canGoBack() ? router.back() : router.replace('/invoices'))}
            hitSlop={12}
          >
            <Ionicons name="chevron-back" size={24} color={colors.text} />
          </Pressable>
          {document && canEdit && document.status === 'draft' ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Edit draft"
              onPress={() => router.push(`/document/new?id=${document.id}`)}
              hitSlop={12}
            >
              <Text style={[styles.editLabel, { color: colors.accent }]}>Edit</Text>
            </Pressable>
          ) : (
            <View style={styles.topSpacer} />
          )}
        </View>

        {documentQuery.isLoading ? (
          <View style={styles.loading}>
            <Skeleton height={28} width="55%" />
            <Skeleton height={96} />
            <Skeleton height={180} />
          </View>
        ) : documentQuery.isError ? (
          <Card>
            <Text style={[styles.muted, { color: colors.danger }]}>
              {errorMessage(documentQuery.error)}
            </Text>
            <Button
              title="Try again"
              variant="secondary"
              onPress={() => void documentQuery.refetch()}
              style={styles.retry}
            />
          </Card>
        ) : !document ? (
          <Card>
            <Text style={[styles.muted, { color: colors.textMuted }]}>
              This document could not be found.
            </Text>
          </Card>
        ) : (
          <>
            <View style={styles.titleBlock}>
              <Text style={[styles.eyebrow, { color: colors.textMuted }]}>
                {DOCUMENT_TITLES[document.docType]}
              </Text>
              <View style={styles.titleRow}>
                <Text style={[styles.title, { color: colors.text }]}>
                  {document.number ?? 'Draft'}
                </Text>
                <StatusPill status={document.shownStatus} />
              </View>
            </View>

            {notice ? (
              <View style={[styles.notice, { backgroundColor: colors.accentSoft }]}>
                <Text style={[styles.noticeText, { color: colors.accent }]}>{notice}</Text>
              </View>
            ) : null}

            <Card style={styles.card}>
              <Text style={[styles.caption, { color: colors.textMuted }]}>Bill to</Text>
              <Text style={[styles.clientName, { color: colors.text }]}>
                {document.clientSnapshot?.name ?? document.clientName ?? 'No client'}
              </Text>
              {document.clientSnapshot?.email ? (
                <Text style={[styles.muted, { color: colors.textMuted }]}>
                  {document.clientSnapshot.email}
                </Text>
              ) : null}
              {document.clientSnapshot?.address ? (
                <Text style={[styles.muted, { color: colors.textMuted }]}>
                  {document.clientSnapshot.address}
                </Text>
              ) : null}
              {document.clientId ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Open client"
                  onPress={() => router.push(`/client/${document.clientId}`)}
                  style={styles.clientLink}
                  hitSlop={8}
                >
                  <Text style={[styles.link, { color: colors.accent }]}>Open client</Text>
                  <Ionicons name="chevron-forward" size={14} color={colors.accent} />
                </Pressable>
              ) : null}
            </Card>

            <Card style={styles.card}>
              <View style={styles.metaRow}>
                <View style={styles.meta}>
                  <Text style={[styles.metaLabel, { color: colors.textMuted }]}>Issued</Text>
                  <Text style={[styles.metaValue, { color: colors.text }]}>
                    {document.issueDate ? formatDate(document.issueDate) : 'Not issued'}
                  </Text>
                </View>
                <View style={styles.meta}>
                  <Text style={[styles.metaLabel, { color: colors.textMuted }]}>
                    {document.docType === 'estimate' ? 'Valid until' : 'Due'}
                  </Text>
                  <Text style={[styles.metaValue, { color: colors.text }]}>
                    {document.docType === 'estimate'
                      ? document.validUntil
                        ? formatDate(document.validUntil)
                        : '—'
                      : document.dueDate
                        ? formatDate(document.dueDate)
                        : '—'}
                  </Text>
                </View>
              </View>
              {document.reference ? (
                <Text style={[styles.muted, { color: colors.textMuted }]}>
                  Reference {document.reference}
                </Text>
              ) : null}
            </Card>

            {ready ? (
              <Card style={styles.card}>
                <Text style={[styles.caption, { color: colors.textMuted }]}>Lines</Text>
                {document.items.length === 0 ? (
                  <Text style={[styles.muted, { color: colors.textMuted }]}>
                    No lines on this document.
                  </Text>
                ) : (
                  document.items.map((item, index) => (
                    <View
                      key={item.id}
                      style={[
                        styles.line,
                        { borderTopColor: colors.border },
                        index === 0 ? styles.firstLine : null,
                      ]}
                    >
                      <View style={styles.lineText}>
                        <Text style={[styles.lineDescription, { color: colors.text }]}>
                          {item.description}
                        </Text>
                        <Text style={[styles.metaLabel, { color: colors.textMuted }]}>
                          {subtotalLine(index)}
                          {item.discountBp ? ` · ${item.discountBp / 100}% off` : ''}
                        </Text>
                      </View>
                      <Text style={[styles.lineAmount, { color: colors.text }]}>
                        {formatMoney(lineNets[index]?.net ?? 0, document.currency)}
                      </Text>
                    </View>
                  ))
                )}

                <View style={[styles.totalsSpacer, { borderTopColor: colors.border }]}>
                  <TotalsBlock
                    totals={document.totals}
                    currency={document.currency}
                    taxMode={document.taxMode}
                  />
                </View>
              </Card>
            ) : (
              <Card style={styles.card}>
                <Skeleton height={16} width="30%" />
                <Skeleton height={14} />
                <Skeleton height={14} width="80%" />
                <Skeleton height={40} />
              </Card>
            )}

            {document.payments.length > 0 ? (
              <Card style={styles.card}>
                <Text style={[styles.caption, { color: colors.textMuted }]}>Payments</Text>
                {document.payments.map((payment) => (
                  <View key={payment.id} style={styles.paymentRow}>
                    <View style={styles.lineText}>
                      <Text style={[styles.lineDescription, { color: colors.text }]}>
                        {formatMoney(payment.amount, document.currency)}
                      </Text>
                      <Text style={[styles.metaLabel, { color: colors.textMuted }]}>
                        {METHOD_LABELS[payment.method] ?? payment.method} ·{' '}
                        {formatDate(payment.paidAt.slice(0, 10))}
                        {payment.reference ? ` · ${payment.reference}` : ''}
                      </Text>
                    </View>
                  </View>
                ))}
              </Card>
            ) : null}

            {document.notes || document.terms ? (
              <Card style={styles.card}>
                {document.notes ? (
                  <>
                    <Text style={[styles.caption, { color: colors.textMuted }]}>Notes</Text>
                    <Text style={[styles.body, { color: colors.text }]}>{document.notes}</Text>
                  </>
                ) : null}
                {document.terms ? (
                  <>
                    <Text style={[styles.caption, { color: colors.textMuted }]}>Terms</Text>
                    <Text style={[styles.body, { color: colors.text }]}>{document.terms}</Text>
                  </>
                ) : null}
              </Card>
            ) : null}

            <View style={styles.actions}>
              {status === 'sent' &&
              document.docType === 'invoice' &&
              canApplyLateFee &&
              lateFeeRule?.enabled &&
              !hasLateFee &&
              document.totals.balance > 0 ? (
                <Button
                  title={`Add late fee (${formatMoney(lateFeePreview, document.currency)})`}
                  variant="secondary"
                  onPress={addLateFee}
                  loading={applyLateFee.isPending}
                />
              ) : null}

              {status === 'draft' && canEdit ? (
                <Button
                  title="Edit draft"
                  variant="secondary"
                  onPress={() => router.push(`/document/new?id=${document.id}`)}
                />
              ) : null}

              {canShow(status, 'paid') && document.totals.balance > 0 && canRecordPayment ? (
                <Button
                  title="Mark paid"
                  variant="secondary"
                  onPress={() => changeStatus('paid', 'Marked paid.')}
                  loading={statusChange.isPending}
                />
              ) : null}

              {canShow(status, 'sent') && canRecordPayment ? (
                <Button
                  title="Undo mark paid"
                  variant="secondary"
                  onPress={() => changeStatus('sent', 'Back to sent.')}
                  loading={statusChange.isPending}
                />
              ) : null}

              {canShow(status, 'void') && canVoid ? (
                <Button
                  title="Void document"
                  variant="danger"
                  onPress={confirmVoid}
                  loading={statusChange.isPending}
                />
              ) : null}

              <Button
                title="Preview and share PDF"
                variant="secondary"
                onPress={() => router.push(`/document/preview?id=${document.id}`)}
              />

              {/* Only a live invoice can be chased: a void one was cancelled. */}
              {document.docType === 'invoice' &&
              document.status === 'sent' &&
              document.totals.balance > 0 ? (
                <Button title="Send reminder" variant="secondary" onPress={openReminder} />
              ) : null}

              {document.totals.paid > 0 ? (
                <Button
                  title="View receipt"
                  variant="secondary"
                  onPress={() => router.push(`/document/receipt?id=${document.id}`)}
                />
              ) : null}

              {canDuplicate ? (
                <Button
                  title="Duplicate"
                  variant="secondary"
                  onPress={duplicateDocument}
                  loading={duplicate.isPending}
                />
              ) : null}

              {document.docType === 'invoice' && canEdit ? (
                <Button
                  title="Repeat this invoice"
                  variant="secondary"
                  onPress={() => router.push(`/recurring/new?documentId=${document.id}`)}
                />
              ) : null}

              {status === 'draft' ? (
                <Button
                  title="Delete draft"
                  variant="ghost"
                  onPress={confirmDelete}
                  loading={removeDocument.isPending}
                />
              ) : null}
            </View>

            {status === 'void' ? (
              <Text style={[styles.footerHint, { color: colors.textMuted }]}>
                This document is void. Its number stays used so numbers never repeat.
              </Text>
            ) : null}
          </>
        )}
      </ScrollView>

      <Sheet visible={reminderOpen} title="Send reminder" onClose={() => setReminderOpen(false)}>
        <Text style={[styles.body, { color: colors.textMuted }]}>
          Edit the message, then send it with WhatsApp or email. Invoxa does not send it for you.
        </Text>
        <TextField label="Subject" value={reminderSubject} onChangeText={setReminderSubject} />
        <TextField label="Message" value={reminderText} onChangeText={setReminderText} multiline />
        <Button
          title="Send with WhatsApp"
          onPress={() =>
            void Linking.openURL(
              whatsappShareUrl(document?.clientSnapshot?.phone ?? null, reminderText),
            )
          }
          disabled={!document?.clientSnapshot?.phone}
        />
        <Button
          title="Send by email"
          variant="secondary"
          onPress={() =>
            void Linking.openURL(
              mailtoUrl(document?.clientSnapshot?.email ?? null, reminderSubject, reminderText),
            )
          }
          disabled={!document?.clientSnapshot?.email}
        />
        <Button title="Share message" variant="secondary" onPress={shareReminder} />
        {!document?.clientSnapshot?.phone ? (
          <Text style={[styles.footerHint, { color: colors.textMuted }]}>
            Add a phone number to this client to open WhatsApp directly.
          </Text>
        ) : null}
      </Sheet>

      <Sheet visible={paymentOpen} title="Record payment" onClose={() => setPaymentOpen(false)}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
          <View style={styles.sheetBody}>
            <TextField
              label={`Amount (${document?.currency ?? ''})`}
              value={amount}
              onChangeText={setAmount}
              placeholder="0.00"
              keyboardType="decimal-pad"
              error={amountError ?? undefined}
              hint={
                document
                  ? `Balance due ${formatMoney(document.totals.balance, document.currency)}`
                  : undefined
              }
            />
            <Text style={[styles.caption, { color: colors.textMuted }]}>Method</Text>
            <View style={styles.methods}>
              {METHODS.map((option) => (
                <FilterChip
                  key={option.value}
                  label={option.label}
                  selected={method === option.value}
                  onPress={() => setMethod(option.value)}
                />
              ))}
            </View>
            <TextField
              label="Reference"
              value={reference}
              onChangeText={setReference}
              placeholder="Transaction ID"
              autoCapitalize="characters"
            />
            <TextField label="Note" value={note} onChangeText={setNote} placeholder="Optional" />
            <Button
              title="Save payment"
              onPress={submitPayment}
              loading={recordPayment.isPending}
            />
          </View>
        </KeyboardAvoidingView>
      </Sheet>

      <Confetti active={celebrate} onDone={() => setCelebrate(false)} />

      {/* The next step follows you down the page: issue a draft, take a payment. */}
      {document &&
      ((status === 'draft' && canIssue) ||
        (canShow(status, 'paid') && document.totals.balance > 0 && canRecordPayment)) ? (
        <StickyActionBar>
          {status === 'draft' && canIssue ? (
            <Button
              title="Issue document"
              onPress={issueDocument}
              loading={issue.isPending}
              style={styles.barButton}
            />
          ) : (
            <Button title="Record payment" onPress={openPayment} style={styles.barButton} />
          )}
        </StickyActionBar>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: {
    padding: spacing.xl,
    gap: spacing.md,
    // Clear of the sticky action bar and the home indicator.
    paddingBottom: 128,
  },
  barButton: {
    flex: 1,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  editLabel: {
    ...typeScale.bodyStrong,
  },
  topSpacer: {
    width: 24,
  },
  loading: {
    gap: spacing.md,
  },
  retry: {
    marginTop: spacing.sm,
  },
  titleBlock: {
    gap: spacing.xs,
  },
  eyebrow: {
    ...typeScale.small,
    textTransform: 'uppercase',
    letterSpacing: 1,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  title: {
    ...typeScale.display,
  },
  notice: {
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  noticeText: {
    ...typeScale.small,
  },
  card: {
    gap: spacing.xs,
  },
  caption: {
    ...typeScale.small,
    textTransform: 'uppercase',
    letterSpacing: 0.8,
  },
  clientName: {
    ...typeScale.bodyStrong,
  },
  muted: {
    ...typeScale.body,
  },
  body: {
    ...typeScale.body,
  },
  clientLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    alignSelf: 'flex-start',
    marginTop: spacing.xs,
  },
  link: {
    ...typeScale.small,
  },
  metaRow: {
    flexDirection: 'row',
    gap: spacing.md,
  },
  meta: {
    flex: 1,
    gap: 2,
  },
  metaLabel: {
    ...typeScale.tiny,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  metaValue: {
    ...typeScale.bodyStrong,
  },
  line: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
    borderTopWidth: 1,
    paddingTop: spacing.sm,
    marginTop: spacing.xs,
  },
  firstLine: {
    borderTopWidth: 0,
    paddingTop: 0,
  },
  lineText: {
    flex: 1,
    gap: 2,
  },
  lineDescription: {
    ...typeScale.body,
  },
  lineAmount: {
    ...typeScale.bodyStrong,
  },
  totalsSpacer: {
    borderTopWidth: 1,
    marginTop: spacing.sm,
    paddingTop: spacing.sm,
  },
  paymentRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    paddingVertical: 2,
  },
  actions: {
    gap: spacing.sm,
    marginTop: spacing.sm,
  },
  footerHint: {
    ...typeScale.small,
    textAlign: 'center',
  },
  sheetBody: {
    gap: spacing.md,
  },
  methods: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
});
