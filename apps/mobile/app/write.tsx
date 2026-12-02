import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useAiWrite, type WriteKind } from '../src/api/write';
import { AiConsentCard, useAiConsent } from '../src/components/AiConsent';
import { Button } from '../src/components/Button';
import { FilterChip } from '../src/components/FilterChip';
import { Screen } from '../src/components/Screen';
import { TextField } from '../src/components/TextField';
import { errorMessage } from '../src/lib/errors';
import { radius, spacing, typeScale } from '../src/theme/tokens';
import { useTheme } from '../src/theme/ThemeProvider';

const KINDS: { value: WriteKind; label: string; placeholder: string }[] = [
  {
    value: 'estimate_scope',
    label: 'Scope',
    placeholder: 'Website redesign for Acme: 5 pages, copy provided, 2 weeks',
  },
  {
    value: 'payment_terms',
    label: 'Payment terms',
    placeholder: '50% deposit, balance on delivery, 14 days',
  },
  {
    value: 'statement_note',
    label: 'Statement note',
    placeholder: 'A short note for a client statement of account',
  },
  {
    value: 'late_fee_note',
    label: 'Late fee',
    placeholder: '2% a month on an invoice 30 days late',
  },
];

export default function WriteScreen() {
  const { colors } = useTheme();
  const router = useRouter();
  const consent = useAiConsent();
  const write = useAiWrite();
  const [kind, setKind] = useState<WriteKind>('estimate_scope');
  const [brief, setBrief] = useState('');
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);

  const selected = KINDS.find((option) => option.value === kind);

  const generate = () => {
    setError(null);
    setText('');
    if (brief.trim().length < 3) {
      setError('Say a little about what you are writing.');
      return;
    }
    write.mutate(
      { kind, brief: brief.trim() },
      {
        onSuccess: (result) => setText(result.text),
        onError: (caught) => setError(errorMessage(caught)),
      },
    );
  };

  const share = () => {
    void Share.share({ message: text.trim() }).catch(() => undefined);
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
            <Text style={[styles.title, { color: colors.text }]}>Write it</Text>
            <View style={styles.topSpacer} />
          </View>

          <Text style={[styles.intro, { color: colors.textMuted }]}>
            Scope, terms, a statement note or a late-fee note. You get a draft to edit, not a
            document that is sent for you.
          </Text>

          {consent.state === 'needs' ? <AiConsentCard onAccept={consent.accept} /> : null}

          <View style={styles.kinds}>
            {KINDS.map((option) => (
              <FilterChip
                key={option.value}
                label={option.label}
                selected={kind === option.value}
                onPress={() => {
                  setKind(option.value);
                  setText('');
                }}
              />
            ))}
          </View>

          <TextField
            label="What is it about?"
            value={brief}
            onChangeText={setBrief}
            placeholder={selected?.placeholder ?? ''}
            multiline
            maxLength={600}
          />

          <Button
            title={text ? 'Write it again' : 'Write it'}
            onPress={generate}
            loading={write.isPending}
            disabled={consent.state !== 'given'}
          />

          {error ? (
            <View style={[styles.errorBox, { backgroundColor: colors.dangerSoft }]}>
              <Text style={[styles.errorText, { color: colors.danger }]}>{error}</Text>
            </View>
          ) : null}

          {text ? (
            <>
              <TextField
                label="Your text"
                value={text}
                onChangeText={setText}
                multiline
                maxLength={2500}
              />
              <Button title="Share text" variant="secondary" onPress={share} />
            </>
          ) : null}

          <Text style={[styles.footnote, { color: colors.textMuted }]}>
            Check names, numbers and dates before you use it. The assistant never saves anything.
          </Text>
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
  kinds: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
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
});
