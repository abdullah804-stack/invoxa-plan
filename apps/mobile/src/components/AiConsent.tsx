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
        Information you enter for an AI action is sent through Invoxa's server to the configured
        provider (Google Gemini, Groq or DeepSeek). Providers may process prompts under their own
        terms; on some free tiers, prompts may be used to improve their products. Drafting and text
        refinement send the text you submit (with detected email addresses and web links removed),
        plus limited settings such as currency, tax mode and language. Receipt scanning sends the
        receipt image to Google Gemini; text visible on the receipt may include names, addresses,
        phone numbers or payment details. Voice transcription sends your recording to Gemini or
        Groq. Ask your books may send your question, with emails and links removed, to classify it.
        AI writing and payment reminders may send the business name. Reminders also send the relevant
        invoice's client name, invoice
        number, outstanding amount, due date and a summary of that client's payment history.
        Do not submit information you are not authorised to share. AI output is a suggestion: review
        every amount, date and statement before using it.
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
