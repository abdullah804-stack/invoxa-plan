import { useEffect, useState } from 'react';
import { StyleSheet, Text } from 'react-native';
import { Button } from './Button';
import { Card } from './Card';
import { readSecure, StorageKeys, writeSecure } from '../lib/storage';
import { spacing, typeScale } from '../theme/tokens';
import { useTheme } from '../theme/ThemeProvider';

/**
 * The AI privacy notice. It is one shared gate, not one screen's copy: every
 * path that sends a prompt, a recording or a receipt photo to a provider asks
 * this hook first, so a new AI screen cannot quietly skip the notice.
 */

export type AiConsentState = 'loading' | 'needs' | 'given';

export function useAiConsent(): { state: AiConsentState; accept: () => void } {
  const [state, setState] = useState<AiConsentState>('loading');

  useEffect(() => {
    let active = true;
    void readSecure(StorageKeys.aiConsent).then((value) => {
      if (active) setState(value === 'accepted' ? 'given' : 'needs');
    });
    return () => {
      active = false;
    };
  }, []);

  const accept = () => {
    setState('given');
    void writeSecure(StorageKeys.aiConsent, 'accepted');
  };

  return { state, accept };
}

/** The notice itself, shown until the user says they understand. */
export function AiConsentCard({ onAccept }: { onAccept: () => void }) {
  const { colors } = useTheme();

  return (
    <Card style={styles.card}>
      <Text style={[styles.title, { color: colors.text }]}>Before you start</Text>
      <Text style={[styles.body, { color: colors.textMuted }]}>
        Your description, the sentence you dictate, or the receipt photo is sent to the AI provider
        this server is set up with (Google Gemini, Groq or DeepSeek). On a free tier that provider
        may use prompts to improve its products. Invoxa never sends your client list or your
        invoices as a whole, never an address or an email, and email addresses and links you type
        are removed before sending. A reminder sends only that client's name, the invoice number,
        the amount and the due date.
      </Text>
      <Button title="I understand — continue" onPress={onAccept} />
    </Card>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: spacing.md,
  },
  title: {
    ...typeScale.section,
  },
  body: {
    ...typeScale.body,
  },
});
