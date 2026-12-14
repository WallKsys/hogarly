import { useQuery } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { canDropRole, exitBalancePolicy, exitBlockers, type Member } from '@/domain/permissions';
import { useSession } from '@/features/auth/SessionProvider';
import { fetchSettlement, settlementKey } from '@/features/household/settlement';
import { deactivateMember, fetchMemberExitStatus, fetchMemberResources, updateMember, type Household } from '@/features/members/api';
import { useExitSplit } from '@/features/members/ExitSplit';
import { ResourceList } from '@/features/members/ResourceList';
import { useMembers } from '@/features/members/useMembers';
import { es } from '@/i18n/es';
import { errorText } from '@/lib/api';
import { Button, Chips, ErrorText, Field, Help, LinkButton, Screen } from '@/ui/controls';
import { Action, ActionBar } from '@/ui/ActionBar';
import { QueryStatus } from '@/ui/QueryStatus';
import { useSave } from '@/ui/useSave';
import { Gone } from '@/ui/Gone';
import { ScreenHelp } from '@/features/help/ScreenHelp';

const asOptions = (members: Member[]) => members.map((m) => ({ value: m.id, label: m.name }));

function Exit({ member, household, me, roleActions }: { member: Member; household: Household; me: Member; roleActions: ReactNode }) {
  const { userId } = useSession();
  const all = household.members;
  const router = useRouter();
  const blockers = exitBlockers(member, all);
  const admins = all.filter((m) => m.role === 'admin' && m.id !== member.id);
  const [asking, setAsking] = useState(false);
  const [guardianId, setGuardianId] = useState(admins.find((m) => m.id === me.id)?.id ?? admins[0]?.id ?? '');
  const resources = useQuery({ queryKey: ['member-resources', member.id], queryFn: () => fetchMemberResources(member.id), enabled: asking });
  const settlement = useQuery({ queryKey: settlementKey(userId), queryFn: fetchSettlement, enabled: asking });
  const exitStatus = useQuery({
    queryKey: ['member-exit-status', member.id],
    queryFn: () => fetchMemberExitStatus(member.id),
    enabled: asking && settlement.data !== false,
  });
  const remove = useSave(deactivateMember, () => router.back());
  const share = useExitSplit({
    household, leaverId: member.id, editable: true, saving: remove.isPending || remove.isSuccess, title: es.members.shareGoesTo,
  });

  if (blockers.length > 0) {
    return (
      <>
        <ActionBar>{roleActions}</ActionBar>
        <Help>{es.members.cannotRemove}</Help>
        {blockers.map((blocker) => <Help key={blocker}>{es.members.blockers[blocker]}</Help>)}
      </>
    );
  }
  if (!asking) {
    return (
      <ActionBar>
        {roleActions}
        <Action icon="account-remove-outline" label={es.actions.remove} name={es.members.remove} danger onPress={() => setAsking(true)} />
      </ActionBar>
    );
  }
  if (!resources.data) return <QueryStatus query={resources} />;
  const status = settlement.data === false ? null : (exitStatus.data ?? null);
  const balancePolicy = status
    ? exitBalancePolicy({
      callerId: me.id,
      leaverId: member.id,
      activeAdmins: all.filter((m) => m.role === 'admin').map((m) => m.id),
      counterparties: status.counterparties,
    })
    : 'clear';
  return (
    <>
      <Help>{es.members.removeHelp}</Help>
      {balancePolicy === 'blocked' && status && (
        <ErrorText>{status.hasPending ? es.errors.reasons.has_pending_payments : es.errors.reasons.has_balance}</ErrorText>
      )}
      {balancePolicy === 'needs_warning' && <ErrorText>{es.members.balanceWarning}</ErrorText>}
      <ResourceList resources={resources.data} />
      {admins.length > 1 && <Chips label={es.members.paymentsGuardian} options={asOptions(admins)} value={guardianId} onChange={setGuardianId} />}
      {share.view}
      <ErrorText>{errorText(remove.error)}</ErrorText>
      <Button
        label={es.members.confirmRemove}
        disabled={remove.isPending || !share.ready || balancePolicy === 'blocked'}
        onPress={() => remove.mutate({
          id: member.id,
          guardianId,
          archive: true,
          split: share.split,
          ...(balancePolicy === 'needs_warning' && { allowBalance: true }),
        })}
      />
      <LinkButton label={es.settings.cancel} onPress={() => setAsking(false)} />
    </>
  );
}

function MemberForm({ member, household, me }: { member: Member; household: Household; me: Member }) {
  const all = household.members;
  const router = useRouter();
  // Lo que se vio al abrir: lo que cambie otro mientras tanto no cuenta como cambio propio.
  const [opened] = useState(member);
  const [name, setName] = useState(opened.name);
  const [guardianId, setGuardianId] = useState(opened.guardianId ?? '');
  const registered = all.filter((m) => m.userId !== null);
  const save = useSave(updateMember, () => router.back());
  const role = useSave(updateMember);
  const changeRole = (next: Member['role']) => role.mutate({ id: member.id, role: next });
  // Solo lo que cambió: lo que no se tocó no pisa lo que otro cambió mientras tanto.
  const changes = {
    ...(name.trim() !== opened.name && { name }),
    ...(member.userId === null && guardianId !== opened.guardianId && { guardianId }),
  };

  const roleActions = (
    <>
      {canDropRole(member, all) && (
        <Action icon="shield-off-outline" label={es.actions.dropAdmin} name={es.members.dropAdmin} disabled={role.isPending} onPress={() => changeRole('member')} />
      )}
      {member.userId !== null && member.role === 'member' && (
        <Action icon="shield-account-outline" label={es.actions.makeAdmin} name={es.members.makeAdmin} disabled={role.isPending} onPress={() => changeRole('admin')} />
      )}
    </>
  );

  return (
    <>
      <Field label={es.onboarding.memberName} value={name} onChangeText={setName} maxLength={40} />
      {member.userId === null && (
        <Chips label={es.members.guardian} options={asOptions(registered)} value={guardianId} onChange={setGuardianId} />
      )}
      <Button
        label={es.settings.save}
        disabled={save.isPending || !name.trim()}
        onPress={() => (Object.keys(changes).length === 0 ? router.back() : save.mutate({ id: member.id, ...changes }))}
      />
      {member.id !== me.id
        ? <Exit member={member} household={household} me={me} roleActions={roleActions} />
        : <ActionBar>{roleActions}</ActionBar>}
      <ErrorText>{errorText(save.error ?? role.error)}</ErrorText>
    </>
  );
}

export default function MemberScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { query, me, isAdmin } = useMembers();
  const member = query.data?.members.find((m) => m.id === id);
  return (
    <Screen back title={member?.name ?? es.members.title} action={<ScreenHelp id="miembro" />}>
      {query.data && me && member && isAdmin ? (
        <MemberForm key={member.id} member={member} household={query.data} me={me} />
      ) : query.data ? (
        <Gone>{es.members.unavailable}</Gone>
      ) : (
        <QueryStatus query={query} />
      )}
    </Screen>
  );
}
