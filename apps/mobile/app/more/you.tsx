import { Ionicons } from '@expo/vector-icons';
import Constants from 'expo-constants';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import { Button } from '../../src/components/Button';
import { Card } from '../../src/components/Card';
import { FormScreen } from '../../src/components/FormScreen';
import { MenuDivider, MenuRow } from '../../src/components/MenuRow';
import { PageHeader } from '../../src/components/PageHeader';
import { Segmented } from '../../src/components/Segmented';
import { useSession } from '../../src/auth/SessionProvider';
import { buildKind } from '../../src/lib/devMenu';
import {
  APP_LOCK_TIMEOUTS,
  checkBiometrics,
  loadAppLock,
  saveAppLock,
  type AppLockSettings,
  type BiometricSupport,
} from '../../src/lib/appLock';
import { roleLabel } from '../../src/lib/labels';
import { ACCENTS, spacing, typeScale, type ThemeMode } from '../../src/theme/tokens';
import { useTheme } from '../../src/theme/ThemeProvider';

const THEME_OPTIONS: { value: ThemeMode; label: string }[] = [
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
  { value: 'system', label: 'System' },
];

/**
 * You: the theme and the one accent, the local app lock, and the account. This
 * is the only page that changes how the app looks, and the accent is saved on
 * the phone rather than on the business.
 */
export default function YouSettingsScreen() {
  const { colors, mode, setMode, accent, setAccent } = useTheme();
  const router = useRouter();
  const { user, activeRole, signOut } = useSession();
  const [appLock, setAppLock] = useState<AppLockSettings | null>(null);
  const [biometrics, setBiometrics] = useState<BiometricSupport | null>(null);
  const [lockNotice, setLockNotice] = useState<string | null>(null);
  const version = Constants.expoConfig?.version ?? '0.1.0';

  useEffect(() => {
    let active = true;
    void (async () => {
      const [settings, support] = await Promise.all([loadAppLock(), checkBiometrics()]);
      if (!active) return;
      setAppLock(settings);
      setBiometrics(support);
    })();
    return () => {
      active = false;
    };
  }, []);

  const setLockEnabled = async (enabled: boolean) => {
    if (!appLock) return;
    if (enabled && (!biometrics?.available || !biometrics.enrolled)) {
      setLockNotice('Set up a fingerprint or face in your phone settings first.');
      return;
    }
    const next = { ...appLock, enabled };
    setAppLock(next);
    await saveAppLock(next);
    setLockNotice(enabled ? 'Saved. The app locks itself after the time you choose.' : 'Saved. App lock is off.');
  };

  const setLockTimeout = async (value: string) => {
    if (!appLock) return;
    const minutes = Number(value);
    if (!Number.isFinite(minutes)) return;
    const next = { ...appLock, timeoutMinutes: minutes };
    setAppLock(next);
    await saveAppLock(next);
    setLockNotice('Saved. This setting stays on this phone.');
  };

  return (
    <FormScreen>
      <PageHeader
        eyebrow="You"
        title="Appearance and account"
        subtitle="Dark is the hero look. Light works just as well."
      />

      <Card style={styles.card}>
        <Text style={[typeScale.eyebrow, { color: colors.textMuted }]}>Theme</Text>
        <Segmented
          options={THEME_OPTIONS}
          value={mode}
          onChange={setMode}
          accessibilityLabel="Theme"
        />
        <Text style={[typeScale.small, { color: colors.textMuted }]}>
          System follows your phone's light or dark setting.
        </Text>
      </Card>

      <Card style={styles.card}>
        <Text style={[typeScale.eyebrow, { color: colors.textMuted }]}>Accent</Text>
        <Text style={[typeScale.small, { color: colors.textMuted }]}>
          One colour, used only for the things that matter: the main button, the active tab, the
          money ring and a paid invoice.
        </Text>
        <View style={styles.swatches}>
          {ACCENTS.map((option) => {
            const selected = option.id === accent;
            return (
              <Pressable
                key={option.id}
                accessibilityRole="button"
                accessibilityLabel={option.label}
                accessibilityState={{ selected }}
                onPress={() => setAccent(option.id)}
                style={styles.swatchHost}
              >
                <View
                  style={[
                    styles.swatchRing,
                    { borderColor: selected ? option.fill : 'transparent' },
                  ]}
                >
                  <View style={[styles.swatch, { backgroundColor: option.fill }]}>
                    {selected ? (
                      <Ionicons name="checkmark" size={16} color={colors.onNeon} />
                    ) : null}
                  </View>
                </View>
                <Text
                  style={[
                    styles.swatchLabel,
                    { color: selected ? colors.text : colors.textMuted },
                  ]}
                  numberOfLines={1}
                >
                  {option.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </Card>

      <Card style={styles.card}>
        <View style={styles.switchRow}>
          <View style={styles.switchText}>
            <Text style={[styles.cardTitle, { color: colors.text }]}>App lock</Text>
            <Text style={[typeScale.small, { color: colors.textMuted }]}>
              {biometrics?.available && biometrics.enrolled
                ? `Ask for your ${biometrics.label} after the app has been in the background.`
                : 'Set up a fingerprint or face in your phone settings to use this.'}
            </Text>
          </View>
          <Switch
            value={appLock?.enabled ?? false}
            onValueChange={(value) => void setLockEnabled(value)}
            disabled={!biometrics?.available || !biometrics?.enrolled}
            accessibilityLabel="App lock"
            trackColor={{ true: colors.neonSoft, false: colors.surfaceMuted }}
            thumbColor={appLock?.enabled ? colors.neon : colors.surface}
          />
        </View>
        {appLock?.enabled ? (
          <>
            <Text style={[typeScale.eyebrow, { color: colors.textMuted }]}>Lock after</Text>
            <Segmented
              options={APP_LOCK_TIMEOUTS.map((option) => ({
                value: option.value,
                label: option.label,
              }))}
              value={String(appLock.timeoutMinutes)}
              onChange={(value) => void setLockTimeout(value)}
              accessibilityLabel="App lock timeout"
            />
          </>
        ) : null}
        {lockNotice ? (
          <Text style={[typeScale.small, { color: colors.textMuted }]}>{lockNotice}</Text>
        ) : null}
        <Text style={[typeScale.small, { color: colors.textMuted }]}>
          The lock is local to this phone. The server never learns that it is on.
        </Text>
      </Card>

      <Card padded={false}>
        <MenuRow
          icon="shield-checkmark-outline"
          title="Privacy notice"
          subtitle="What is stored, what Gemini sees, what stays on the phone"
          onPress={() => router.push('/privacy')}
        />
        <MenuDivider />
        <MenuRow
          icon="sparkles-outline"
          title="AI notice"
          subtitle="Prompts go to Google and may train its models"
          onPress={() => router.push('/privacy')}
        />
      </Card>

      <Card style={styles.card}>
        <Text style={[typeScale.eyebrow, { color: colors.textMuted }]}>Account</Text>
        <Text style={[typeScale.bodyStrong, { color: colors.text }]} numberOfLines={1}>
          {user?.name ?? 'Signed in'}
        </Text>
        <Text style={[typeScale.small, { color: colors.textMuted }]} numberOfLines={1}>
          {user?.email ?? ''}
        </Text>
        {activeRole ? (
          <Text style={[typeScale.small, { color: colors.textMuted }]}>
            {roleLabel(activeRole)} · Invoxa {version} · {buildKind()}
          </Text>
        ) : null}
        <Button title="Sign out" variant="danger" onPress={() => void signOut()} />
        <Button
          title="Delete account"
          variant="ghost"
          onPress={() => router.push('/account/delete')}
        />
      </Card>

      <Text style={[typeScale.small, { color: colors.textMuted, textAlign: 'center' }]}>
        Say it. Send it. Get paid.
      </Text>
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
  swatches: {
    flexDirection: 'row',
    gap: spacing.md,
  },
  swatchHost: {
    alignItems: 'center',
    gap: spacing.xs,
    flex: 1,
  },
  swatchRing: {
    width: 52,
    height: 52,
    borderRadius: 26,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  swatch: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  swatchLabel: {
    ...typeScale.tiny,
    letterSpacing: 0,
    textTransform: 'none',
    textAlign: 'center',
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
});
