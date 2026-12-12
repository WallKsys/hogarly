import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { Text } from 'react-native';
import { useSession } from '@/features/auth/SessionProvider';
import { SignOutButton } from '@/features/auth/SignOutButton';
import { fetchHouseholdSummary } from '@/features/household/api';
import { OutboxBanner } from '@/features/outbox/OutboxBanner';
import { useMembers } from '@/features/members/useMembers';
import { useMyHousehold } from '@/features/household/useMyHousehold';
import { es } from '@/i18n/es';
import { formatDate } from '@/i18n/format';
import { Button, ErrorText, Help, Label, Row, Screen } from '@/ui/controls';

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

  return (
    <Screen title={summary.data?.name ?? es.appName}>
      <OutboxBanner />
      {isAdmin && <Help>{es.home.administers}</Help>}
      {summary.isError && !summary.data && (
        <>
          <ErrorText>{es.offline.title}</ErrorText>
          <Button label={es.offline.retry} onPress={() => void summary.refetch()} />
        </>
      )}
      {summary.data && (
        <>
          <Label>{es.home.period}</Label>
          <Help>{`${formatDate(summary.data.cycle.startsOn)} – ${formatDate(summary.data.cycle.endsOn)}`}</Help>
          <Label>{es.home.members}</Label>
          {summary.data.members.map((member) => <Text key={member.id}>{member.display_name}</Text>)}
        </>
      )}
      <Row label={es.settings.title} onPress={() => router.push('/configuracion')} />
      <SignOutButton />
    </Screen>
  );
}
