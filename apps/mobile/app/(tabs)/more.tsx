import Constants from 'expo-constants';
import { useRouter } from 'expo-router';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { Avatar } from '../../src/components/Avatar';
import { MenuDivider, MenuGroup, MenuRow } from '../../src/components/MenuRow';
import { Reveal } from '../../src/components/Reveal';
import { Screen } from '../../src/components/Screen';
import { useProfile, useTeam } from '../../src/api/hooks';
import { useSession } from '../../src/auth/SessionProvider';
import { ACCENTS, spacing, typeScale } from '../../src/theme/tokens';
import { useTheme } from '../../src/theme/ThemeProvider';
import { buildKind, serverHost } from '../../src/lib/devMenu';
import { roleLabel } from '../../src/lib/labels';

/**
 * More: five groups, each one page deeper. Every row carries its current value
 * so this screen answers "what is set up?" without opening anything, and no
 * single page scrolls for more than about two screens.
 */
export default function MoreScreen() {
  const { colors, mode, accent } = useTheme();
  const { user, activeRole, businesses, activeBusinessId } = useSession();
  const profile = useProfile();
  const router = useRouter();
  const business = profile.data?.business;
  const team = useTeam();
  const version = Constants.expoConfig?.version ?? '0.1.0';
  const accentLabel = ACCENTS.find((entry) => entry.id === accent)?.label ?? 'Cyan mint';
  const businessName =
    businesses.find((entry) => entry.id === activeBusinessId)?.name ??
    business?.name ??
    'Your business';

  return (
    <Screen edges={['top', 'left', 'right']}>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <Reveal>
          <View style={styles.header}>
            <Avatar
              name={user?.name ?? businessName}
              uri={profile.data?.logo?.dataUrl}
              size={52}
              tone="solid"
            />
            <View style={styles.headerText}>
              <Text style={[styles.name, { color: colors.text }]} numberOfLines={1}>
                {user?.name ?? 'Your account'}
              </Text>
              <Text style={[typeScale.small, { color: colors.textMuted }]} numberOfLines={1}>
                {[businessName, roleLabel(activeRole)].filter(Boolean).join(' · ')}
              </Text>
              {user?.email ? (
                <Text style={[typeScale.small, { color: colors.textMuted }]} numberOfLines={1}>
                  {user.email}
                </Text>
              ) : null}
            </View>
          </View>
        </Reveal>

        <Reveal delay={60}>
          <MenuGroup
            title="Money"
            rows={
              <>
                <MenuRow
                  icon="pricetags-outline"
                  title="Tax and rates"
                  value={
                    business?.taxPresets?.length ? `${business.taxPresets.length} saved` : 'Not set'
                  }
                  onPress={() => router.push('/more/money')}
                />
                <MenuDivider />
                <MenuRow
                  icon="notifications-outline"
                  title="Reminders"
                  value={
                    business?.reminders?.enabled
                      ? `${business.reminders.daysBefore}d before`
                      : 'Off'
                  }
                  onPress={() => router.push('/more/money')}
                />
                <MenuDivider />
                <MenuRow
                  icon="time-outline"
                  title="Late fees"
                  value={business?.lateFee?.enabled ? 'On' : 'Off'}
                  onPress={() => router.push('/more/money')}
                />
                <MenuDivider />
                <MenuRow
                  icon="card-outline"
                  title="Payment details"
                  value={
                    business?.payment?.link || business?.payment?.instructions ? 'Added' : 'None'
                  }
                  onPress={() => router.push('/onboarding')}
                />
              </>
            }
          />
        </Reveal>

        <Reveal delay={120}>
          <MenuGroup
            title="Business"
            rows={
              <>
                <MenuRow
                  icon="briefcase-outline"
                  title="Profile and branding"
                  subtitle="Name, contact, logo, colours on the PDF"
                  value={business?.name}
                  onPress={() => router.push('/onboarding')}
                />
                <MenuDivider />
                <MenuRow
                  icon="repeat-outline"
                  title="Recurring invoices"
                  subtitle="Repeat an invoice on a schedule"
                  onPress={() => router.push('/recurring')}
                />
                <MenuDivider />
                <MenuRow
                  icon="layers-outline"
                  title="Businesses"
                  subtitle="Switch, add one, or join with a code"
                  value={`${businesses.length}`}
                  onPress={() => router.push('/business')}
                />
              </>
            }
          />
        </Reveal>

        <Reveal delay={180}>
          <MenuGroup
            title="People"
            rows={
              <>
                <MenuRow
                  icon="people-outline"
                  title="Team and roles"
                  subtitle="Invite staff or viewers, change roles"
                  value={team.data ? `${team.data.members.length}` : undefined}
                  onPress={() => router.push('/business/team')}
                />
                <MenuDivider />
                <MenuRow
                  icon="pulse-outline"
                  title="Activity"
                  subtitle="Who issued, recorded and changed what"
                  onPress={() => router.push('/activity')}
                />
              </>
            }
          />
        </Reveal>

        <Reveal delay={240}>
          <MenuGroup
            title="Data"
            rows={
              <>
                <MenuRow
                  icon="cloud-upload-outline"
                  title="Backup and restore"
                  subtitle="A JSON copy you own, restored by merging"
                  onPress={() => router.push('/backup')}
                />
                <MenuDivider />
                <MenuRow
                  icon="download-outline"
                  title="Export"
                  subtitle="Invoices and expenses as CSV"
                  onPress={() => router.push('/reports')}
                />
              </>
            }
          />
        </Reveal>

        <Reveal delay={300}>
          <MenuGroup
            title="You"
            rows={
              <>
                <MenuRow
                  icon="color-palette-outline"
                  title="Appearance"
                  subtitle="Theme and accent colour"
                  value={`${mode === 'system' ? 'System' : mode === 'dark' ? 'Dark' : 'Light'} · ${accentLabel}`}
                  onPress={() => router.push('/more/you')}
                />
                <MenuDivider />
                <MenuRow
                  icon="lock-closed-outline"
                  title="App lock and biometrics"
                  subtitle="Face or fingerprint, lock after"
                  onPress={() => router.push('/more/security')}
                />
                <MenuDivider />
                <MenuRow
                  icon="shield-checkmark-outline"
                  title="Privacy notice"
                  subtitle="What is stored and what Gemini sees"
                  onPress={() => router.push('/privacy')}
                />
              </>
            }
          />
        </Reveal>

        <View style={styles.about}>
          <Text style={[typeScale.small, { color: colors.textMuted }]}>
            Invoxa {version} · Say it. Send it. Get paid.
          </Text>
          <Text style={[typeScale.small, { color: colors.textMuted }]}>
            {buildKind()} · {serverHost()}
          </Text>
        </View>
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: {
    padding: spacing.gutter,
    gap: spacing.lg,
    paddingBottom: spacing.xxl + spacing.xl,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  headerText: {
    flex: 1,
    gap: 2,
  },
  name: {
    ...typeScale.title,
  },
  about: {
    alignItems: 'center',
    gap: 2,
    paddingTop: spacing.sm,
  },
});
