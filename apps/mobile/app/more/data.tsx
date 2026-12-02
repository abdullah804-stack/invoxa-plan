import { can } from '@invoxa/shared';
import { useRouter } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';
import { Button } from '../../src/components/Button';
import { Card } from '../../src/components/Card';
import { FormScreen } from '../../src/components/FormScreen';
import { MenuDivider, MenuRow } from '../../src/components/MenuRow';
import { PageHeader } from '../../src/components/PageHeader';
import { useSession } from '../../src/auth/SessionProvider';
import { spacing, typeScale } from '../../src/theme/tokens';
import { useTheme } from '../../src/theme/ThemeProvider';

/**
 * Data: one way to take a copy out, one way to put it back, and the exports
 * that already live where the records are.
 */
export default function DataSettingsScreen() {
  const { colors } = useTheme();
  const router = useRouter();
  const { activeRole } = useSession();
  const canBackup = activeRole ? can(activeRole, 'backup:export') : false;
  const canRestore = activeRole ? can(activeRole, 'backup:restore') : false;

  return (
    <FormScreen>
      <PageHeader
        eyebrow="Data"
        title="Your records, portable"
        subtitle="Nothing is locked in: a backup is a JSON file you keep."
      />

      <Card style={styles.card}>
        <Text style={[typeScale.eyebrow, { color: colors.textMuted }]}>Backup</Text>
        <Text style={[typeScale.small, { color: colors.textMuted }]}>
          A backup holds this business: clients, projects, invoices, expenses, time and saved
          prices. Restoring merges it back in and never overwrites an invoice number.
        </Text>
        <View style={styles.actions}>
          <Button
            title={canBackup ? 'Back up now' : 'Only an owner can back up'}
            icon="cloud-upload-outline"
            onPress={() => router.push('/backup')}
            disabled={!canBackup}
          />
          <Button
            title="Restore from a file"
            variant="secondary"
            icon="cloud-download-outline"
            onPress={() => router.push('/backup')}
            disabled={!canRestore}
          />
        </View>
      </Card>

      <Card padded={false}>
        <MenuRow
          icon="download-outline"
          title="Invoices as CSV"
          subtitle="Every invoice in the current range"
          onPress={() => router.push('/reports')}
        />
        <MenuDivider />
        <MenuRow
          icon="receipt-outline"
          title="Expenses as CSV"
          subtitle="Categories, vendors and tax"
          onPress={() => router.push('/expenses')}
        />
        <MenuDivider />
        <MenuRow
          icon="shield-checkmark-outline"
          title="Privacy notice"
          subtitle="What is stored, and what Gemini sees"
          onPress={() => router.push('/privacy')}
        />
      </Card>

      <Text style={[typeScale.small, { color: colors.textMuted }]}>
        Backup files stay on your phone until you share them. Invoxa never emails a backup
        anywhere.
      </Text>
    </FormScreen>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: spacing.md,
  },
  actions: {
    gap: spacing.sm,
  },
});
