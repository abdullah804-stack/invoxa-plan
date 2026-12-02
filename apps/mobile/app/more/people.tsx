import { can } from '@invoxa/shared';
import { useRouter } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';
import { Avatar } from '../../src/components/Avatar';
import { Button } from '../../src/components/Button';
import { Card } from '../../src/components/Card';
import { FormScreen } from '../../src/components/FormScreen';
import { MenuDivider, MenuRow } from '../../src/components/MenuRow';
import { PageHeader } from '../../src/components/PageHeader';
import { Segmented } from '../../src/components/Segmented';
import { useTeam } from '../../src/api/hooks';
import { useSession } from '../../src/auth/SessionProvider';
import { roleLabel } from '../../src/lib/labels';
import { spacing, typeScale } from '../../src/theme/tokens';
import { useTheme } from '../../src/theme/ThemeProvider';

/**
 * The people side: who has access, what happened lately, and which business is
 * active. Switching business lives here because it changes every number, so it
 * should not be a stray tap.
 */
export default function PeopleSettingsScreen() {
  const { colors } = useTheme();
  const router = useRouter();
  const { activeRole, businesses, activeBusinessId, setActiveBusiness } = useSession();
  const canManage = activeRole ? can(activeRole, 'members:manage') : false;
  const team = useTeam();

  return (
    <FormScreen>
      <PageHeader
        eyebrow="People"
        title="Team and access"
        subtitle="Who can see the books, and what they can do."
      />

      <Card style={styles.card}>
        <Text style={[typeScale.eyebrow, { color: colors.textMuted }]}>This business</Text>
        {team.data?.members?.length ? (
          team.data.members.slice(0, 4).map((member) => (
            <View key={member.id} style={styles.member}>
              <Avatar name={member.name} size={34} />
              <View style={styles.memberText}>
                <Text style={[typeScale.bodyStrong, { color: colors.text }]} numberOfLines={1}>
                  {member.name}
                  {member.isYou ? ' (you)' : ''}
                </Text>
                <Text style={[typeScale.small, { color: colors.textMuted }]} numberOfLines={1}>
                  {roleLabel(member.role)}
                </Text>
              </View>
            </View>
          ))
        ) : (
          <Text style={[typeScale.small, { color: colors.textMuted }]}>
            Just you for now. Invite someone when the work grows.
          </Text>
        )}
        <Button
          title={canManage ? 'Manage team' : 'See the team'}
          variant="secondary"
          icon="people-outline"
          onPress={() => router.push('/business/team')}
        />
      </Card>

      <Card padded={false}>
        <MenuRow
          icon="pulse-outline"
          title="Activity"
          subtitle="Who issued, recorded and changed what"
          onPress={() => router.push('/activity')}
        />
        <MenuDivider />
        <MenuRow
          icon="grid-outline"
          title="All businesses"
          subtitle="Switch, create another, or join with an invite code"
          value={`${businesses.length}`}
          onPress={() => router.push('/business')}
        />
      </Card>

      {businesses.length > 1 ? (
        <Card style={styles.card}>
          <Text style={[typeScale.eyebrow, { color: colors.textMuted }]}>Active business</Text>
          <Segmented
            options={businesses.map((entry) => ({
              value: entry.id,
              label: entry.name.length > 14 ? `${entry.name.slice(0, 13)}…` : entry.name,
            }))}
            value={activeBusinessId ?? ''}
            onChange={(id) => setActiveBusiness(id)}
            accessibilityLabel="Switch business"
          />
          <Text style={[typeScale.small, { color: colors.textMuted }]}>
            Every invoice, client and report follows the active business.
          </Text>
        </Card>
      ) : null}
    </FormScreen>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: spacing.md,
  },
  member: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  memberText: {
    flex: 1,
    gap: 1,
  },
});
