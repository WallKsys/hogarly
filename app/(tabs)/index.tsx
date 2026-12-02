import { useQuery } from '@tanstack/react-query';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback } from 'react';
import { Text } from 'react-native';
import { useSession } from '@/features/auth/SessionProvider';
import { SignOutButton } from '@/features/auth/SignOutButton';
import { fetchHouseholdSummary } from '@/features/household/api';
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
  const { refetch } = summary;
  // El inicio sigue montado mientras se usan otras pantallas: al volver, se relee.
  useFocusEffect(useCallback(() => {
    if (householdId !== null) void refetch();
  }, [householdId, refetch]));

  return (
    <Screen title={summary.data?.name ?? es.appName}>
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
          <Help>
            {summary.data.cycle
              ? `${formatDate(summary.data.cycle.starts_on)} – ${formatDate(summary.data.cycle.ends_on)}`
              : es.home.noPeriod}
          </Help>
          <Label>{es.home.members}</Label>
          {summary.data.members.map((member) => <Text key={member.id}>{member.display_name}</Text>)}
        </>
      )}
      <Row label={es.settings.title} onPress={() => router.push('/configuracion')} />
      <SignOutButton />
    </Screen>
  );
}
