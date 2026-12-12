import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useSession } from '@/features/auth/SessionProvider';
import { SignOutButton } from '@/features/auth/SignOutButton';
import { fetchHouseholdSummary } from '@/features/household/api';
import { OutboxBanner } from '@/features/outbox/OutboxBanner';
import { useMembers } from '@/features/members/useMembers';
import { useMyHousehold } from '@/features/household/useMyHousehold';
import { es } from '@/i18n/es';
import { formatDate } from '@/i18n/format';
import { Button, ErrorText, Group, Help, InfoRow, Initial, Screen } from '@/ui/controls';
import { Hero, HeroAction } from '@/ui/Hero';

export default function Home() {
  const router = useRouter();
  const { userId } = useSession();
  const membership = useMyHousehold(userId);
  const { isAdmin } = useMembers();
  const householdId = membership.status === 'ready' ? membership.householdId : null;
  const summary = useQuery({
    queryKey: ['household-summary', householdId],
    queryFn: () => fetchHouseholdSummary(householdId ?? ''),
    enabled: householdId !== null,
  });

  const cycle = summary.data?.cycle;
  return (
    <Screen
      tab
      hero={(
        <Hero
          title={summary.data?.name ?? es.appName}
          {...(cycle && { caption: `${formatDate(cycle.startsOn)} – ${formatDate(cycle.endsOn)}` })}
          action={<HeroAction icon="cog-outline" label={es.settings.title} onPress={() => router.push('/configuracion')} />}
        />
      )}
    >
      <OutboxBanner />
      {isAdmin && <Help>{es.home.administers}</Help>}
      {summary.isError && !summary.data && (
        <>
          <ErrorText>{es.offline.title}</ErrorText>
          <Button label={es.offline.retry} onPress={() => void summary.refetch()} />
        </>
      )}
      {summary.data && (
        <Group title={es.home.members}>
          {summary.data.members.map((member) => <InfoRow key={member.id} label={member.display_name} leading={<Initial name={member.display_name} />} />)}
        </Group>
      )}
      <SignOutButton />
    </Screen>
  );
}
