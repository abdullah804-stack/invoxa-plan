import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useAsk } from '../src/api/ask';
import { Button } from '../src/components/Button';
import { Card } from '../src/components/Card';
import { FilterChip } from '../src/components/FilterChip';
import { Screen } from '../src/components/Screen';
import { TextField } from '../src/components/TextField';
import { errorMessage } from '../src/lib/errors';
import { radius, spacing, typeScale } from '../src/theme/tokens';
import { useTheme } from '../src/theme/ThemeProvider';

const EXAMPLES = [
  'Who owes me the most?',
  'How much did I earn this year?',
  'How much tax is on this quarter?',
  'Which invoices are late?',
];

export default function AskScreen() {
  const { colors } = useTheme();
  const router = useRouter();
  const ask = useAsk();
  const [question, setQuestion] = useState('');
  const [error, setError] = useState<string | null>(null);

  const submit = (text: string) => {
    const trimmed = text.trim();
    setQuestion(trimmed);
    setError(null);
    if (trimmed.length < 3) {
      setError('Ask a question about your invoices.');
      return;
    }
    ask.mutate(trimmed, {
      onError: (caught) => setError(errorMessage(caught)),
    });
  };

  const result = ask.data;

  return (
    <Screen edges={['top', 'bottom', 'left', 'right']}>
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
          <Text style={[styles.title, { color: colors.text }]}>Ask your books</Text>
          <View style={styles.topSpacer} />
        </View>

        <Text style={[styles.intro, { color: colors.textMuted }]}>
          Ask about the money in your invoices. The assistant only reads the question; every figure
          is calculated by Invoxa from your own records.
        </Text>

        <View style={styles.examples}>
          {EXAMPLES.map((example) => (
            <FilterChip
              key={example}
              label={example}
              selected={false}
              onPress={() => submit(example)}
            />
          ))}
        </View>

        <TextField
          label="Your question"
          value={question}
          onChangeText={setQuestion}
          placeholder="Who owes me the most?"
          maxLength={300}
          returnKeyType="search"
          onSubmitEditing={() => submit(question)}
        />

        <Button title="Ask" onPress={() => submit(question)} loading={ask.isPending} />

        {error ? (
          <View style={[styles.errorBox, { backgroundColor: colors.dangerSoft }]}>
            <Text style={[styles.errorText, { color: colors.danger }]}>{error}</Text>
          </View>
        ) : null}

        {result ? (
          <Card style={styles.answerCard}>
            <Text style={[styles.answer, { color: colors.text }]}>{result.answer}</Text>
            {result.highlights.length > 0 ? (
              <View style={styles.highlights}>
                {result.highlights.map((row) => (
                  <View
                    key={`${row.label}-${row.value}`}
                    style={[styles.highlight, { borderTopColor: colors.border }]}
                  >
                    <Text
                      style={[styles.highlightLabel, { color: colors.textMuted }]}
                      numberOfLines={1}
                    >
                      {row.label}
                    </Text>
                    <Text style={[styles.highlightValue, { color: colors.text }]}>{row.value}</Text>
                  </View>
                ))}
              </View>
            ) : null}
            <Text style={[styles.scope, { color: colors.textMuted }]}>From {result.scope}.</Text>
          </Card>
        ) : null}

        <Text style={[styles.footnote, { color: colors.textMuted }]}>
          Only your invoices are read. Nothing is changed by a question.
        </Text>
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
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
  examples: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  answerCard: {
    gap: spacing.md,
  },
  answer: {
    ...typeScale.body,
  },
  highlights: {
    gap: 0,
  },
  highlight: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingVertical: spacing.sm,
  },
  highlightLabel: {
    ...typeScale.body,
    flex: 1,
  },
  highlightValue: {
    ...typeScale.bodyStrong,
  },
  scope: {
    ...typeScale.small,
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
