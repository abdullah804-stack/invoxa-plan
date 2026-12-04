import { Ionicons } from '@expo/vector-icons';
import Constants from 'expo-constants';
import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Button } from '../../src/components/Button';
import { Card } from '../../src/components/Card';
import { FormScreen } from '../../src/components/FormScreen';
import { MenuDivider, MenuRow } from '../../src/components/MenuRow';
import { PageHeader } from '../../src/components/PageHeader';
import { Segmented } from '../../src/components/Segmented';
import { useSession } from '../../src/auth/SessionProvider';
import { buildKind, serverHost } from '../../src/lib/devMenu';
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
  const version = Constants.expoConfig?.version ?? '0.1.0';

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
                  style={[styles.swatchLabel, { color: selected ? colors.text : colors.textMuted }]}
                  numberOfLines={1}
                >
                  {option.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </Card>

      <Card padded={false}>
        <MenuRow
          icon="lock-closed-outline"
          title="App lock and biometrics"
          subtitle="Face or fingerprint, and how soon the app locks"
          onPress={() => router.push('/more/security')}
        />
        <MenuDivider />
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
            {roleLabel(activeRole)} · Invoxa {version} · {buildKind()} · {serverHost()}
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
});
