import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, Switch, Text, View } from 'react-native';
import { Button } from '../../src/components/Button';
import { Card } from '../../src/components/Card';
import { FormScreen } from '../../src/components/FormScreen';
import { MenuDivider, MenuRow } from '../../src/components/MenuRow';
import { PageHeader } from '../../src/components/PageHeader';
import { Segmented } from '../../src/components/Segmented';
import {
  APP_LOCK_TIMEOUTS,
  checkBiometrics,
  loadAppLock,
  saveAppLock,
  unlockWithBiometrics,
  type AppLockSettings,
  type BiometricSupport,
} from '../../src/lib/appLock';
import { spacing, typeScale } from '../../src/theme/tokens';
import { useTheme } from '../../src/theme/ThemeProvider';

/**
 * App lock and biometrics: whether this phone can check a fingerprint or face,
 * whether Invoxa asks for it, and how long it may sit in the background first.
 * Everything on this page is stored on the phone; the server never learns it.
 */
export default function AppLockScreen() {
  const { colors } = useTheme();
  const router = useRouter();
  const [appLock, setAppLock] = useState<AppLockSettings | null>(null);
  const [biometrics, setBiometrics] = useState<BiometricSupport | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [testing, setTesting] = useState(false);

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

  const supported = Boolean(biometrics?.available && biometrics.enrolled);
  const label = biometrics?.label ?? 'fingerprint or face';

  const setLockEnabled = async (enabled: boolean) => {
    if (!appLock) return;
    if (enabled && !supported) {
      setNotice('Set up a fingerprint or face in your phone settings first.');
      return;
    }
    const next = { ...appLock, enabled };
    setAppLock(next);
    await saveAppLock(next);
    setNotice(
      enabled ? 'Saved. Invoxa will ask for your biometric to unlock.' : 'Saved. App lock is off.',
    );
  };

  const setLockTimeout = async (value: string) => {
    if (!appLock) return;
    const minutes = Number(value);
    if (!Number.isFinite(minutes)) return;
    const next = { ...appLock, timeoutMinutes: minutes };
    setAppLock(next);
    await saveAppLock(next);
    setNotice('Saved. This setting stays on this phone.');
  };

  const testUnlock = async () => {
    setNotice(null);
    setTesting(true);
    const ok = await unlockWithBiometrics();
    setTesting(false);
    setNotice(ok ? 'Unlocked. Biometrics are working on this phone.' : 'Not unlocked. Try again.');
  };

  return (
    <FormScreen>
      <PageHeader
        eyebrow="You"
        title="App lock and biometrics"
        subtitle="Only your fingerprint or face opens Invoxa when it is locked."
      />

      <Card style={styles.card}>
        <View style={styles.statusRow}>
          <View style={[styles.mark, { backgroundColor: colors.neonSoft }]}>
            <Ionicons
              name={supported ? 'finger-print' : 'finger-print-outline'}
              size={22}
              color={supported ? colors.neonText : colors.textMuted}
            />
          </View>
          <View style={styles.statusText}>
            <Text style={[styles.cardTitle, { color: colors.text }]}>
              {supported ? `This phone has your ${label}` : 'No biometrics set up'}
            </Text>
            <Text style={[typeScale.small, { color: colors.textMuted }]}>
              {supported
                ? 'Invoxa uses the check your phone already trusts. It never sees the fingerprint or face itself.'
                : 'Add a fingerprint or face in your phone settings, then come back to turn the lock on.'}
            </Text>
          </View>
        </View>

        <View style={[styles.divider, { backgroundColor: colors.border }]} />

        <View style={styles.switchRow}>
          <View style={styles.switchText}>
            <Text style={[styles.cardTitle, { color: colors.text }]}>App lock</Text>
            <Text style={[typeScale.small, { color: colors.textMuted }]}>
              {supported
                ? `Ask for your ${label} after the app has been in the background.`
                : 'Available once your phone has a fingerprint or face set up.'}
            </Text>
          </View>
          <Switch
            value={appLock?.enabled ?? false}
            onValueChange={(value) => void setLockEnabled(value)}
            disabled={!supported}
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
            <Button
              title="Test unlock"
              variant="secondary"
              icon="lock-open-outline"
              loading={testing}
              disabled={!supported}
              onPress={() => void testUnlock()}
            />
          </>
        ) : null}

        {notice ? (
          <Text style={[typeScale.small, { color: colors.textMuted }]}>{notice}</Text>
        ) : null}
      </Card>

      <Card style={styles.card}>
        <Text style={[typeScale.eyebrow, { color: colors.textMuted }]}>What the lock covers</Text>
        <View style={styles.point}>
          <Ionicons name="checkmark-circle-outline" size={16} color={colors.neonText} />
          <Text style={[typeScale.small, styles.pointText, { color: colors.textMuted }]}>
            The whole app is hidden while it is locked, including totals and client names.
          </Text>
        </View>
        <View style={styles.point}>
          <Ionicons name="checkmark-circle-outline" size={16} color={colors.neonText} />
          <Text style={[typeScale.small, styles.pointText, { color: colors.textMuted }]}>
            Your session stays signed in, so unlocking does not ask for a password.
          </Text>
        </View>
        <View style={styles.point}>
          <Ionicons name="checkmark-circle-outline" size={16} color={colors.neonText} />
          <Text style={[typeScale.small, styles.pointText, { color: colors.textMuted }]}>
            The setting lives on this phone. The server never learns that the lock is on.
          </Text>
        </View>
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
          icon="key-outline"
          title="Sign-in and password"
          subtitle="Your account, email and sessions"
          onPress={() => router.push('/more/you')}
        />
      </Card>

      <Text style={[typeScale.small, { color: colors.textMuted }]}>
        If biometrics cannot be checked, Invoxa stays open rather than locking you out of your own
        books.
      </Text>
    </FormScreen>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: spacing.md,
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  mark: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statusText: {
    flex: 1,
    gap: 2,
  },
  cardTitle: {
    ...typeScale.section,
    fontSize: 16,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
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
  point: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
  },
  pointText: {
    flex: 1,
  },
});
