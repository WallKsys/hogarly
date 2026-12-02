import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useSession } from '@/features/auth/SessionProvider';
import { myHouseholdKey } from '@/features/household/useMyHousehold';
import { leaveHousehold } from '@/features/invitations/api';
import { fetchMemberResources, type Household } from '@/features/members/api';
import { exitBlockers, type Member } from '@/features/members/members';
import { ResourceList } from '@/features/members/ResourceList';
import { useMembers } from '@/features/members/useMembers';
import { es } from '@/i18n/es';
import { Button, CheckRow, ErrorText, Field, Help, Label, Screen } from '@/ui/controls';
import { QueryStatus } from '@/ui/QueryStatus';

function useLeave() {
  const { userId } = useSession();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: leaveHousehold,
    onSuccess: async () => {
      await queryClient.cancelQueries();
      // Nada del hogar anterior queda en memoria, y las invitaciones se vuelven a consultar.
      queryClient.removeQueries({ predicate: (query) => query.queryKey[0] !== myHouseholdKey(userId)[0] });
      queryClient.setQueryData(myHouseholdKey(userId), null);
    },
  });
}

function DeleteHousehold({ household, me }: { household: Household; me: Member }) {
  const [name, setName] = useState('');
  const leave = useLeave();
  const others = household.members.filter((m) => m.id !== me.id);
  return (
    <>
      <Help>{es.leave.deletesHousehold(household.name)}</Help>
      {others.length > 0 && <ErrorText>{es.leave.alsoDeletes(others.map((m) => m.name).join(', '))}</ErrorText>}
      <Field label={es.leave.typeName} value={name} onChangeText={setName} />
      <ErrorText>{leave.isError ? es.settings.failed : undefined}</ErrorText>
      <Button
        label={es.leave.deleteAndLeave}
        disabled={leave.isPending || name.trim() !== household.name.trim()}
        onPress={() => leave.mutate({ confirmName: name, successors: [], archive: false })}
      />
    </>
  );
}

function Leave({ household, me }: { household: Household; me: Member }) {
  const others = household.members.filter((m) => m.userId !== null && m.id !== me.id);
  const needsSuccessor = me.role === 'admin' && !others.some((m) => m.role === 'admin');
  const [chosen, setChosen] = useState<string[]>(needsSuccessor && others.length === 1 ? others.map((m) => m.id) : []);
  const resources = useQuery({ queryKey: ['member-resources', me.id], queryFn: () => fetchMemberResources(me.id) });
  const leave = useLeave();
  const blockers = exitBlockers(me, household.members, household.basis).filter((b) => b !== 'lastAdmin');

  if (blockers.length > 0) {
    return (
      <>
        <Help>{es.leave.cannot}</Help>
        {blockers.map((blocker) => <Help key={blocker}>{es.members.blockers[blocker]}</Help>)}
      </>
    );
  }
  if (!resources.data) return <QueryStatus query={resources} />;
  return (
    <>
      <Help>{es.leave.help}</Help>
      {needsSuccessor && others.length === 1 && <Help>{es.leave.willAdminister(others[0]?.name ?? '')}</Help>}
      {needsSuccessor && others.length > 1 && (
        <>
          <Label>{es.leave.chooseAdmins}</Label>
          {others.map((m) => (
            <CheckRow
              key={m.id}
              label={m.name}
              checked={chosen.includes(m.id)}
              onToggle={() => setChosen((c) => (c.includes(m.id) ? c.filter((id) => id !== m.id) : [...c, m.id]))}
            />
          ))}
        </>
      )}
      <ResourceList resources={resources.data} />
      <ErrorText>{leave.isError ? es.settings.failed : undefined}</ErrorText>
      <Button
        label={es.leave.leave}
        disabled={leave.isPending || (needsSuccessor && chosen.length === 0)}
        onPress={() => leave.mutate({ confirmName: null, successors: needsSuccessor ? chosen : [], archive: true })}
      />
    </>
  );
}

export default function LeaveScreen() {
  const { query, me } = useMembers();
  const alone = query.data?.members.filter((m) => m.userId !== null).length === 1;
  return (
    <Screen title={es.leave.title}>
      {!query.data || !me ? <QueryStatus query={query} />
        : alone ? <DeleteHousehold household={query.data} me={me} />
        : <Leave household={query.data} me={me} />}
    </Screen>
  );
}
