import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { exitBalancePolicy, exitBlockers, type Member } from '@/domain/permissions';
import { useSession } from '@/features/auth/SessionProvider';
import { fetchSettlement, settlementKey } from '@/features/household/settlement';
import { changeMyHousehold } from '@/features/household/useMyHousehold';
import { leaveHousehold } from '@/features/invitations/api';
import { fetchMemberExitStatus, fetchMemberResources, type Household } from '@/features/members/api';
import { useExitSplit } from '@/features/members/ExitSplit';
import { ResourceList } from '@/features/members/ResourceList';
import { useMembers } from '@/features/members/useMembers';
import { es } from '@/i18n/es';
import { errorText } from '@/lib/api';
import { doneLeavingHousehold, startLeavingHousehold } from '@/lib/intent';
import { Button, CheckRow, ErrorText, Field, Group, Help, Screen } from '@/ui/controls';
import { QueryStatus } from '@/ui/QueryStatus';
import { ScreenHelp } from '@/features/help/ScreenHelp';

function useLeave() {
  const { userId } = useSession();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: leaveHousehold,
    // Salir es a propósito: que no se avise como si me hubieran sacado.
    onMutate: startLeavingHousehold,
    onError: doneLeavingHousehold,
    onSuccess: () => changeMyHousehold(queryClient, userId, null),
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
      <ErrorText>{errorText(leave.error)}</ErrorText>
      <Button
        label={es.leave.deleteAndLeave}
        disabled={leave.isPending || name.trim() !== household.name.trim()}
        onPress={() => leave.mutate({ confirmName: name, successors: [], archive: false })}
      />
    </>
  );
}

function Leave({ household, me }: { household: Household; me: Member }) {
  const { userId } = useSession();
  const others = household.members.filter((m) => m.userId !== null && m.id !== me.id);
  const needsSuccessor = me.role === 'admin' && !others.some((m) => m.role === 'admin');
  const [chosen, setChosen] = useState<string[]>(needsSuccessor && others.length === 1 ? others.map((m) => m.id) : []);
  const resources = useQuery({ queryKey: ['member-resources', me.id], queryFn: () => fetchMemberResources(me.id) });
  const settlement = useQuery({ queryKey: settlementKey(userId), queryFn: fetchSettlement });
  const exitStatus = useQuery({
    queryKey: ['member-exit-status', me.id],
    queryFn: () => fetchMemberExitStatus(me.id),
    enabled: settlement.data !== false,
  });
  const leave = useLeave();
  const editable = me.role === 'admin';
  const share = useExitSplit({
    household, leaverId: me.id, editable, saving: leave.isPending || leave.isSuccess,
    title: editable ? es.leave.shareEditable : es.leave.shareGoesTo,
  });
  const blockers = exitBlockers(me, household.members).filter((b) => b !== 'last_admin');

  if (blockers.length > 0) {
    return (
      <>
        <Help>{es.leave.cannot}</Help>
        {blockers.map((blocker) => <Help key={blocker}>{es.members.blockers[blocker]}</Help>)}
      </>
    );
  }
  if (!resources.data) return <QueryStatus query={resources} />;
  const status = settlement.data === false ? null : (exitStatus.data ?? null);
  const balancePolicy = status
    ? exitBalancePolicy({
      callerId: me.id,
      leaverId: me.id,
      activeAdmins: household.members.filter((m) => m.role === 'admin').map((m) => m.id),
      counterparties: status.counterparties,
    })
    : 'clear';
  if (balancePolicy === 'blocked' && status) {
    return (
      <>
        <Help>{es.leave.cannot}</Help>
        <ErrorText>{status.hasPending ? es.errors.reasons.has_pending_payments : es.errors.reasons.has_balance}</ErrorText>
      </>
    );
  }
  return (
    <>
      <Help>{es.leave.help}</Help>
      {balancePolicy === 'needs_warning' && <ErrorText>{es.leave.balanceWarning}</ErrorText>}
      {needsSuccessor && others.length === 1 && <Help>{es.leave.willAdminister(others[0]?.name ?? '')}</Help>}
      {needsSuccessor && others.length > 1 && (
        <Group title={es.leave.chooseAdmins}>
          {others.map((m) => (
            <CheckRow
              key={m.id}
              label={m.name}
              checked={chosen.includes(m.id)}
              onToggle={() => setChosen((c) => (c.includes(m.id) ? c.filter((id) => id !== m.id) : [...c, m.id]))}
            />
          ))}
        </Group>
      )}
      <ResourceList resources={resources.data} />
      {share.view}
      <ErrorText>{errorText(leave.error)}</ErrorText>
      <Button
        label={es.leave.leave}
        disabled={leave.isPending || !share.ready || (needsSuccessor && chosen.length === 0)}
        onPress={() => leave.mutate({
          successors: needsSuccessor ? chosen : [],
          archive: true,
          split: share.split,
          ...(balancePolicy === 'needs_warning' && { allowBalance: true }),
        })}
      />
    </>
  );
}

export default function LeaveScreen() {
  const { query, me } = useMembers();
  const alone = query.data?.members.filter((m) => m.userId !== null).length === 1;
  return (
    <Screen back title={es.leave.title} action={<ScreenHelp id="salir" />}>
      {!query.data || !me ? <QueryStatus query={query} />
        : alone ? <DeleteHousehold household={query.data} me={me} />
        : <Leave household={query.data} me={me} />}
    </Screen>
  );
}
