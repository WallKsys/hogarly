import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Text } from 'react-native';
import { signOut } from '@/features/auth/api';
import { useSession } from '@/features/auth/SessionProvider';
import { fetchHouseholdSummary } from '@/features/household/api';
import { useMyHousehold } from '@/features/household/useMyHousehold';
import { es } from '@/i18n/es';
import { formatDate } from '@/i18n/format';
import { Button, ErrorText, Help, Label, LinkButton, Screen } from '@/ui/controls';

export default function Home() {
  const { userId } = useSession();
  const membership = useMyHousehold(userId);
  const householdId = membership.status === 'ready' ? membership.householdId : null;
  const summary = useQuery({
    queryKey: ['household-summary', householdId],
    queryFn: () => fetchHouseholdSummary(householdId ?? ''),
    enabled: householdId !== null,
  });
  const [signOutFailed, setSignOutFailed] = useState(false);

  return (
    <Screen title={summary.data?.name ?? es.appName}>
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
      <LinkButton label={es.home.signOut} onPress={() => signOut().catch(() => setSignOutFailed(true))} />
      <ErrorText>{signOutFailed ? es.home.signOutFailed : undefined}</ErrorText>
    </Screen>
  );
}
