import { can } from '@invoxa/shared';
import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import { StyleSheet, Switch, Text, View } from 'react-native';
import { Button } from '../../src/components/Button';
import { Card } from '../../src/components/Card';
import { FormScreen } from '../../src/components/FormScreen';
import { PageHeader } from '../../src/components/PageHeader';
import { Segmented } from '../../src/components/Segmented';
import { TextField } from '../../src/components/TextField';
import { useProfile, useUpdateProfile } from '../../src/api/hooks';
import { useSession } from '../../src/auth/SessionProvider';
import { errorMessage } from '../../src/lib/errors';
import { amountToInput, parseAmountToMinor } from '../../src/lib/money';
import { ensureNotificationPermission } from '../../src/lib/reminders';
import { radius, spacing, typeScale } from '../../src/theme/tokens';
import { useTheme } from '../../src/theme/ThemeProvider';

const LATE_FEE_OPTIONS: { value: 'percent' | 'fixed'; label: string }[] = [
  { value: 'percent', label: 'Percent' },
  { value: 'fixed', label: 'Fixed amount' },
];

/**
 * Money settings, moved out of the old Settings scroll. Three cards, each one
 * a short form whose buttons stay above the keyboard.
 */
export default function MoneySettingsScreen() {
  const { colors } = useTheme();
  const { activeRole } = useSession();
  const profile = useProfile();
  const updateProfile = useUpdateProfile();
  const business = profile.data?.business;
  const currency = business?.currency ?? 'USD';
  const taxPresets = business?.taxPresets ?? [];
  const canManage = activeRole ? can(activeRole, 'business:update') : false;
  const canConfigureLateFee = activeRole ? can(activeRole, 'lateFee:configure') : false;

  const [remindersEnabled, setRemindersEnabled] = useState(true);
  const [reminderHour, setReminderHour] = useState('9');
  const [reminderDays, setReminderDays] = useState('2');
  const [reminderNotice, setReminderNotice] = useState<string | null>(null);
  const [lateFeeEnabled, setLateFeeEnabled] = useState(false);
  const [lateFeeType, setLateFeeType] = useState<'percent' | 'fixed'>('percent');
  const [lateFeeValue, setLateFeeValue] = useState('');
  const [lateFeeGrace, setLateFeeGrace] = useState('0');
  const [lateFeeNotice, setLateFeeNotice] = useState<string | null>(null);
  const [presetName, setPresetName] = useState('');
  const [presetRate, setPresetRate] = useState('');
  const [presetNotice, setPresetNotice] = useState<string | null>(null);

  useEffect(() => {
    const reminders = business?.reminders;
    if (!reminders) return;
    setRemindersEnabled(reminders.enabled);
    setReminderHour(String(reminders.hour));
    setReminderDays(String(reminders.daysBefore));
  }, [business?.id, business?.reminders]);

  useEffect(() => {
    const rule = business?.lateFee;
    if (!rule) return;
    setLateFeeEnabled(rule.enabled);
    setLateFeeType(rule.type);
    setLateFeeValue(
      rule.type === 'percent'
        ? rule.value > 0
          ? String(rule.value / 100)
          : ''
        : amountToInput(rule.value, currency),
    );
    setLateFeeGrace(String(rule.graceDays));
  }, [business?.id, business?.lateFee, business?.currency, currency]);

  const savePresets = (
    next: { name: string; rateBp: number; note?: string | null }[],
    message: string,
  ) => {
    updateProfile.mutate(
      { taxPresets: next },
      {
        onSuccess: () => setPresetNotice(message),
        onError: (error) => setPresetNotice(errorMessage(error)),
      },
    );
  };

  const addTaxPreset = () => {
    const name = presetName.trim();
    const percent = Number(presetRate.trim().replace(',', '.'));
    if (!name) {
      setPresetNotice('Give the rate a name, such as VAT 20%.');
      return;
    }
    if (!Number.isFinite(percent) || percent < 0 || percent > 100) {
      setPresetNotice('Enter a rate between 0 and 100.');
      return;
    }
    if (taxPresets.some((preset) => preset.name.toLowerCase() === name.toLowerCase())) {
      setPresetNotice('That name is already saved. Remove it first to change the rate.');
      return;
    }
    savePresets(
      [
        ...taxPresets.map((preset) => ({
          name: preset.name,
          rateBp: preset.rateBp,
          note: preset.note,
        })),
        { name, rateBp: Math.round(percent * 100), note: 'Check your local rate.' },
      ],
      'Saved. It is now a one-tap chip in the invoice editor.',
    );
    setPresetName('');
    setPresetRate('');
  };

  const removeTaxPreset = (name: string) => {
    savePresets(
      taxPresets
        .filter((preset) => preset.name !== name)
        .map((preset) => ({ name: preset.name, rateBp: preset.rateBp, note: preset.note })),
      'Removed.',
    );
  };

  const saveReminders = async () => {
    setReminderNotice(null);
    const hour = Number(reminderHour.trim());
    const days = Number(reminderDays.trim());
    if (!Number.isInteger(hour) || hour < 0 || hour > 23) {
      setReminderNotice('Choose an hour from 0 to 23');
      return;
    }
    if (!Number.isInteger(days) || days < 0 || days > 7) {
      setReminderNotice('Choose 0 to 7 days before the due date');
      return;
    }
    try {
      await updateProfile.mutateAsync({
        reminders: { enabled: remindersEnabled, hour, daysBefore: days },
      });
      if (!remindersEnabled) {
        setReminderNotice('Saved. Due-date reminders are off.');
        return;
      }
      const allowed = await ensureNotificationPermission();
      setReminderNotice(
        allowed
          ? 'Saved. Reminders are scheduled on this phone.'
          : 'Saved in the app. Notifications are blocked in your phone settings.',
      );
    } catch (error) {
      setReminderNotice(errorMessage(error));
    }
  };

  const saveLateFee = async () => {
    setLateFeeNotice(null);
    const days = Number(lateFeeGrace.trim());
    if (!Number.isInteger(days) || days < 0 || days > 365) {
      setLateFeeNotice('Choose 0 to 365 grace days');
      return;
    }
    let value: number;
    if (lateFeeType === 'percent') {
      const percent = Number(lateFeeValue.trim().replace(',', '.'));
      if (!Number.isFinite(percent) || percent < 0 || percent > 100) {
        setLateFeeNotice('Enter a percentage from 0 to 100');
        return;
      }
      value = Math.round(percent * 100);
    } else {
      const minor = parseAmountToMinor(lateFeeValue, currency);
      if (minor === null) {
        setLateFeeNotice('Enter a fee amount');
        return;
      }
      value = minor;
    }
    try {
      await updateProfile.mutateAsync({
        lateFee: { enabled: lateFeeEnabled, type: lateFeeType, value, graceDays: days },
      });
      setLateFeeNotice(
        lateFeeEnabled
          ? 'Saved. A late fee is never added automatically; you confirm each one.'
          : 'Saved. Late fees are off.',
      );
    } catch (error) {
      setLateFeeNotice(errorMessage(error));
    }
  };

  return (
    <FormScreen>
      <PageHeader
        eyebrow="Money"
        title="How you bill"
        subtitle="Tax rates, due-date reminders and the optional late fee."
      />

      <Card style={styles.card}>
        <Text style={[styles.cardTitle, { color: colors.text }]}>Tax rates</Text>
        <Text style={[typeScale.small, { color: colors.textMuted }]}>
          Saved rates become one-tap chips in the invoice editor. Invoxa does not set rates for you:
          check your local tax authority.
        </Text>
        {taxPresets.length === 0 ? (
          <Text style={[typeScale.small, { color: colors.textMuted }]}>No rates saved yet.</Text>
        ) : (
          taxPresets.map((preset) => (
            <View key={preset.name} style={styles.presetRow}>
              <View style={styles.presetText}>
                <Text style={[typeScale.bodyStrong, { color: colors.text }]}>{preset.name}</Text>
                <Text style={[typeScale.small, { color: colors.textMuted }]}>
                  {preset.rateBp / 100}%{preset.note ? ` · ${preset.note}` : ''}
                </Text>
              </View>
              <Button
                title="Remove"
                variant="ghost"
                onPress={() => removeTaxPreset(preset.name)}
                style={styles.smallButton}
              />
            </View>
          ))
        )}
        {canManage ? (
          <>
            <View style={styles.fieldRow}>
              <View style={styles.field}>
                <TextField
                  label="Name"
                  value={presetName}
                  onChangeText={setPresetName}
                  placeholder="VAT 20%"
                  returnKeyType="next"
                />
              </View>
              <View style={styles.field}>
                <TextField
                  label="Rate %"
                  value={presetRate}
                  onChangeText={setPresetRate}
                  placeholder="20"
                  keyboardType="decimal-pad"
                  returnKeyType="done"
                />
              </View>
            </View>
            <Button
              title="Add this rate"
              variant="secondary"
              icon="add"
              onPress={addTaxPreset}
              loading={updateProfile.isPending}
            />
            {presetNotice ? (
              <Text style={[typeScale.small, { color: colors.textMuted }]}>{presetNotice}</Text>
            ) : null}
          </>
        ) : (
          <Text style={[typeScale.small, { color: colors.textMuted }]}>
            Only an owner can change tax rates.
          </Text>
        )}
      </Card>

      {canManage ? (
        <Card style={styles.card}>
          <View style={styles.switchRow}>
            <View style={styles.switchText}>
              <Text style={[styles.cardTitle, { color: colors.text }]}>Due-date reminders</Text>
              <Text style={[typeScale.small, { color: colors.textMuted }]}>
                A local notification before an invoice is due. Nothing is emailed.
              </Text>
            </View>
            <Switch
              value={remindersEnabled}
              onValueChange={setRemindersEnabled}
              accessibilityLabel="Due-date reminders"
              trackColor={{ true: colors.neonSoft, false: colors.surfaceMuted }}
              thumbColor={remindersEnabled ? colors.neon : colors.surface}
            />
          </View>
          <View style={styles.fieldRow}>
            <View style={styles.field}>
              <TextField
                label="Hour (0-23)"
                value={reminderHour}
                onChangeText={setReminderHour}
                keyboardType="number-pad"
                maxLength={2}
                returnKeyType="next"
              />
            </View>
            <View style={styles.field}>
              <TextField
                label="Days before"
                value={reminderDays}
                onChangeText={setReminderDays}
                keyboardType="number-pad"
                maxLength={1}
                returnKeyType="done"
              />
            </View>
          </View>
          {reminderNotice ? (
            <Text style={[typeScale.small, { color: colors.textMuted }]}>{reminderNotice}</Text>
          ) : null}
          <Button
            title="Save reminders"
            variant="secondary"
            onPress={() => void saveReminders()}
            loading={updateProfile.isPending}
          />
        </Card>
      ) : null}

      {canConfigureLateFee ? (
        <Card style={styles.card}>
          <View style={styles.switchRow}>
            <View style={styles.switchText}>
              <Text style={[styles.cardTitle, { color: colors.text }]}>Optional late fee</Text>
              <Text style={[typeScale.small, { color: colors.textMuted }]}>
                Off by default. You still confirm each fee on the invoice.
              </Text>
            </View>
            <Switch
              value={lateFeeEnabled}
              onValueChange={setLateFeeEnabled}
              accessibilityLabel="Late fee enabled"
              trackColor={{ true: colors.neonSoft, false: colors.surfaceMuted }}
              thumbColor={lateFeeEnabled ? colors.neon : colors.surface}
            />
          </View>
          <Segmented
            options={LATE_FEE_OPTIONS}
            value={lateFeeType}
            onChange={setLateFeeType}
            accessibilityLabel="Late fee type"
          />
          <View style={styles.fieldRow}>
            <View style={styles.field}>
              <TextField
                label={lateFeeType === 'percent' ? 'Percent' : `Amount (${currency})`}
                value={lateFeeValue}
                onChangeText={setLateFeeValue}
                keyboardType="decimal-pad"
                placeholder={lateFeeType === 'percent' ? '1.5' : '0.00'}
                returnKeyType="next"
              />
            </View>
            <View style={styles.field}>
              <TextField
                label="Grace days"
                value={lateFeeGrace}
                onChangeText={setLateFeeGrace}
                keyboardType="number-pad"
                maxLength={3}
                returnKeyType="done"
              />
            </View>
          </View>
          <Button
            title="Save late fee"
            variant="secondary"
            onPress={() => void saveLateFee()}
            loading={updateProfile.isPending}
          />
          {lateFeeNotice ? (
            <Text style={[typeScale.small, { color: colors.textMuted }]}>{lateFeeNotice}</Text>
          ) : null}
        </Card>
      ) : null}

      <View style={styles.note}>
        <Ionicons name="information-circle-outline" size={14} color={colors.textMuted} />
        <Text style={[typeScale.small, { color: colors.textMuted }]}>
          Reminders and the lock are local to this phone. Tax rates and late-fee rules belong to the
          business, so your team sees them too.
        </Text>
      </View>
    </FormScreen>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: spacing.md,
  },
  cardTitle: {
    ...typeScale.section,
    fontSize: 16,
  },
  presetRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  presetText: {
    flex: 1,
    gap: 1,
  },
  smallButton: {
    minHeight: 36,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.md,
  },
  fieldRow: {
    flexDirection: 'row',
    gap: spacing.md,
  },
  field: {
    flex: 1,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  switchText: {
    flex: 1,
    gap: 2,
  },
  note: {
    flexDirection: 'row',
    gap: spacing.sm,
    alignItems: 'flex-start',
    paddingHorizontal: spacing.xs,
  },
});
