import { can, type SupportedLanguage } from '@invoxa/shared';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Button } from '../../src/components/Button';
import { Card } from '../../src/components/Card';
import { FormScreen } from '../../src/components/FormScreen';
import { MenuDivider, MenuRow } from '../../src/components/MenuRow';
import { PageHeader } from '../../src/components/PageHeader';
import { Segmented } from '../../src/components/Segmented';
import { useProfile, useUpdateProfile } from '../../src/api/hooks';
import { useSession } from '../../src/auth/SessionProvider';
import { errorMessage } from '../../src/lib/errors';
import { spacing, typeScale } from '../../src/theme/tokens';
import { useTheme } from '../../src/theme/ThemeProvider';

const LANGUAGE_OPTIONS: { value: SupportedLanguage; label: string }[] = [
  { value: 'en', label: 'English' },
  { value: 'es', label: 'Español' },
  { value: 'fr', label: 'Français' },
];

/**
 * The business itself: who it is on a document, what language invoices print
 * in, and how numbers are made. Editing the profile stays in onboarding, which
 * already handles the logo and brand colour.
 */
export default function BusinessSettingsScreen() {
  const { colors } = useTheme();
  const router = useRouter();
  const { activeRole } = useSession();
  const profile = useProfile();
  const updateProfile = useUpdateProfile();
  const business = profile.data?.business;
  const canManage = activeRole ? can(activeRole, 'business:update') : false;
  const [language, setLanguage] = useState<SupportedLanguage>('en');
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    const saved = business?.language;
    if (saved === 'en' || saved === 'es' || saved === 'fr') setLanguage(saved);
  }, [business?.language]);

  const saveLanguage = async (value: SupportedLanguage) => {
    const previous = language;
    setLanguage(value);
    setNotice(null);
    try {
      await updateProfile.mutateAsync({ language: value });
      setNotice('Saved. New invoices print in this language.');
    } catch (error) {
      setLanguage(previous);
      setNotice(errorMessage(error));
    }
  };

  return (
    <FormScreen>
      <PageHeader
        eyebrow="Business"
        title={business?.name ?? 'Your business'}
        subtitle="What appears on every invoice, and how it is numbered."
        action={
          canManage ? (
            <Button
              title="Edit"
              variant="secondary"
              onPress={() => router.push('/onboarding')}
              style={styles.edit}
            />
          ) : undefined
        }
      />

      <Card style={styles.card}>
        <Text style={[typeScale.eyebrow, { color: colors.textMuted }]}>On the invoice</Text>
        {[
          { label: 'Name', value: business?.name ?? '—' },
          { label: 'Email', value: business?.email ?? 'Not added' },
          { label: 'Phone', value: business?.phone ?? 'Not added' },
          { label: 'Address', value: business?.address ?? 'Not added' },
          { label: 'Tax ID', value: business?.taxId ?? 'Not added' },
        ].map((row) => (
          <View key={row.label} style={styles.row}>
            <Text style={[typeScale.small, { color: colors.textMuted }]}>{row.label}</Text>
            <Text style={[styles.value, { color: colors.text }]} numberOfLines={2}>
              {row.value}
            </Text>
          </View>
        ))}
        {!profile.data?.logo ? (
          <Text style={[typeScale.small, { color: colors.textMuted }]}>
            No logo yet. A plain invoice is fine; add one when you have a moment.
          </Text>
        ) : null}
      </Card>

      <Card style={styles.card}>
        <Text style={[typeScale.eyebrow, { color: colors.textMuted }]}>Defaults</Text>
        <View style={styles.row}>
          <Text style={[typeScale.small, { color: colors.textMuted }]}>Currency</Text>
          <Text style={[styles.value, { color: colors.text }]}>{business?.currency ?? '—'}</Text>
        </View>
        <View style={styles.row}>
          <Text style={[typeScale.small, { color: colors.textMuted }]}>Payment terms</Text>
          <Text style={[styles.value, { color: colors.text }]}>
            {business?.dueDays ?? 0} days
          </Text>
        </View>
        <View style={styles.row}>
          <Text style={[typeScale.small, { color: colors.textMuted }]}>Tax mode</Text>
          <Text style={[styles.value, { color: colors.text }]}>
            {business?.taxMode === 'included'
              ? 'Included in prices'
              : business?.taxMode === 'exempt'
                ? 'Exempt'
                : 'Added on top'}
          </Text>
        </View>
        {canManage ? (
          <Button
            title="Change defaults"
            variant="secondary"
            icon="create-outline"
            onPress={() => router.push('/onboarding')}
          />
        ) : null}
      </Card>

      {canManage && business ? (
        <Card style={styles.card}>
          <Text style={[typeScale.eyebrow, { color: colors.textMuted }]}>Invoice language</Text>
          <Segmented
            options={LANGUAGE_OPTIONS}
            value={language}
            onChange={(value) => void saveLanguage(value)}
            accessibilityLabel="Invoice language"
          />
          <Text style={[typeScale.small, { color: colors.textMuted }]}>
            New invoices and PDFs print in this language. Issued ones keep the language they were
            sent with.
          </Text>
          {notice ? (
            <Text style={[typeScale.small, { color: colors.textMuted }]}>{notice}</Text>
          ) : null}
        </Card>
      ) : null}

      <Card padded={false}>
        <MenuRow
          icon="pricetags-outline"
          title="Numbering"
          subtitle="Invoice, estimate and credit-note prefixes"
          value={
            business
              ? `${business.numbering.invoice} · ${business.numbering.estimate} · ${business.numbering.credit_note}`
              : undefined
          }
          onPress={() => router.push('/onboarding')}
        />
        <MenuDivider />
        <MenuRow
          icon="repeat-outline"
          title="Recurring invoices"
          subtitle="Repeat an invoice weekly, monthly or yearly"
          onPress={() => router.push('/recurring')}
        />
      </Card>
    </FormScreen>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: spacing.sm,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  value: {
    ...typeScale.bodyStrong,
    flexShrink: 1,
    textAlign: 'right',
  },
  edit: {
    minHeight: 40,
    paddingHorizontal: spacing.lg,
  },
});
