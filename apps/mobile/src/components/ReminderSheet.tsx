import { buildReminderMessage } from '@invoxa/shared';
import { useEffect, useRef, useState } from 'react';
import { Share, StyleSheet, Text, View } from 'react-native';
import {
  useAiReminder,
  type AiReminderResult,
  type ReminderHistory,
  type ReminderStage,
} from '../api/aiReminder';
import { errorMessage } from '../lib/errors';
import { radius, spacing, typeScale } from '../theme/tokens';
import { useTheme } from '../theme/ThemeProvider';
import { AiConsentCard, useAiConsent } from './AiConsent';
import { Button } from './Button';
import { Sheet } from './Sheet';
import { TextField } from './TextField';

const STAGE_LABELS: Record<ReminderStage, string> = {
  nudge: 'Friendly nudge',
  follow_up: 'Firm follow-up',
  final: 'Final notice',
};

interface ReminderSheetProps {
  visible: boolean;
  onClose: () => void;
  documentId: string;
  clientName: string | null;
  number: string | null;
  amount: number;
  currency: string;
  dueDate: string | null;
  daysUntilDue: number;
  businessName: string;
  language?: string | null;
}

function historyLine(history: ReminderHistory): string {
  const paid =
    history.paidInvoices === 1 ? '1 invoice paid' : `${history.paidInvoices} invoices paid`;
  if (history.averageDaysLate === 0) return `${paid} · always on time`;
  const days = history.averageDaysLate === 1 ? 'day' : 'days';
  return `${paid} · usually ${history.averageDaysLate} ${days} late`;
}

/**
 * One reminder, written for the invoice's stage and open for editing before it
 * is shared. The standard wording appears first so the sheet is never empty if
 * the assistant is slow, unconfigured or out of quota; the AI version replaces
 * it when it arrives, and the sender can rewrite anything.
 */
export function ReminderSheet({
  visible,
  onClose,
  documentId,
  clientName,
  number,
  amount,
  currency,
  dueDate,
  daysUntilDue,
  businessName,
  language,
}: ReminderSheetProps) {
  const { colors } = useTheme();
  const consent = useAiConsent();
  const reminder = useAiReminder();
  const [subject, setSubject] = useState('');
  const [text, setText] = useState('');
  const [stage, setStage] = useState<ReminderStage | null>(null);
  const [source, setSource] = useState<'ai' | 'template'>('template');
  const [history, setHistory] = useState<ReminderHistory | null>(null);
  const [error, setError] = useState<string | null>(null);
  /** Reopening the same invoice reuses the message instead of spending another request. */
  const written = useRef<{ documentId: string; result: AiReminderResult } | null>(null);

  const show = (result: AiReminderResult) => {
    setSubject(result.subject);
    setText(result.text);
    setStage(result.stage);
    setSource(result.source);
    setHistory(result.history);
  };

  useEffect(() => {
    if (!visible) return;

    const standard = buildReminderMessage({
      clientName,
      businessName,
      number,
      amount,
      currency,
      dueDate,
      daysUntilDue,
      language,
    });
    setError(null);

    // No consent, no prompt: the standard wording above is still shareable.
    if (consent.state !== 'given') {
      setSubject(standard.subject);
      setText(standard.body);
      setStage(null);
      setSource('template');
      setHistory(null);
      return;
    }

    const previous = written.current;
    if (previous && previous.documentId === documentId) {
      show(previous.result);
      return;
    }

    setSubject(standard.subject);
    setText(standard.body);
    setStage(null);
    setSource('template');
    setHistory(null);

    let active = true;
    reminder.mutate(documentId, {
      onSuccess: (result) => {
        if (!active) return;
        written.current = { documentId, result };
        show(result);
      },
      onError: (caught) => {
        if (active) setError(errorMessage(caught));
      },
    });
    return () => {
      active = false;
    };
  }, [visible, documentId, consent.state]);

  const share = () => {
    void Share.share({
      message: text.trim(),
      ...(subject.trim() ? { title: subject.trim() } : {}),
    }).catch(() => undefined);
  };

  const writing = reminder.isPending;
  const badge = writing
    ? 'Writing…'
    : source === 'ai' && stage
      ? STAGE_LABELS[stage]
      : 'Standard reminder';

  return (
    <Sheet visible={visible} title="Send reminder" onClose={onClose}>
      {consent.state === 'needs' ? <AiConsentCard onAccept={consent.accept} /> : null}

      <View style={styles.metaRow}>
        <View style={[styles.badge, { backgroundColor: colors.surfaceMuted }]}>
          <Text style={[styles.badgeLabel, { color: colors.textMuted }]}>{badge}</Text>
        </View>
        {history && history.paidInvoices > 1 ? (
          <Text style={[styles.meta, { color: colors.textMuted }]} numberOfLines={1}>
            {historyLine(history)}
          </Text>
        ) : null}
      </View>

      {error ? (
        <Text style={[styles.meta, { color: colors.textMuted }]}>
          The assistant is unavailable right now, so this is the standard wording. You can still
          edit and send it.
        </Text>
      ) : null}

      <TextField label="Subject" value={subject} onChangeText={setSubject} maxLength={140} />
      <TextField
        label="Message"
        value={text}
        onChangeText={setText}
        multiline
        maxLength={1600}
        accessibilityHint="Edit the reminder before sharing it"
      />

      <Button title="Share message" onPress={share} disabled={!text.trim() || writing} />

      <Text style={[styles.footnote, { color: colors.textMuted }]}>
        Invoxa never sends this for you. Edit anything that does not sound like you, then pick
        WhatsApp, email or another app.
      </Text>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    flexWrap: 'wrap',
  },
  badge: {
    borderRadius: radius.pill,
    paddingHorizontal: spacing.sm,
    paddingVertical: 3,
  },
  badgeLabel: {
    ...typeScale.tiny,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  meta: {
    ...typeScale.small,
    flexShrink: 1,
  },
  footnote: {
    ...typeScale.small,
    textAlign: 'center',
  },
});
