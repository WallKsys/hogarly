import { useQuery } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { canDropRole, exitBlockers, type Member } from '@/domain/permissions';
import { deactivateMember, fetchMemberResources, updateMember, type Household } from '@/features/members/api';
import { useExitSplit } from '@/features/members/ExitSplit';
import { ResourceList } from '@/features/members/ResourceList';
import { useMembers } from '@/features/members/useMembers';
import { es } from '@/i18n/es';
import { errorText } from '@/lib/api';
import { Button, Chips, ErrorText, Field, Help, LinkButton, Screen } from '@/ui/controls';
import { QueryStatus } from '@/ui/QueryStatus';
import { useSave } from '@/ui/useSave';

const asOptions = (members: Member[]) => members.map((m) => ({ value: m.id, label: m.name }));

function Exit({ member, household, me }: { member: Member; household: Household; me: Member }) {
  const all = household.members;
  const router = useRouter();
  const blockers = exitBlockers(member, all);
  const admins = all.filter((m) => m.role === 'admin' && m.id !== member.id);
  const [asking, setAsking] = useState(false);
  const [guardianId, setGuardianId] = useState(admins.find((m) => m.id === me.id)?.id ?? admins[0]?.id ?? '');
  const resources = useQuery({ queryKey: ['member-resources', member.id], queryFn: () => fetchMemberResources(member.id), enabled: asking });
  const remove = useSave(deactivateMember, () => router.back());
  const share = useExitSplit({
    household, leaverId: member.id, editable: true, saving: remove.isPending || remove.isSuccess, title: es.members.shareGoesTo,
  });

  if (blockers.length > 0) {
    return (
      <>
        <Help>{es.members.cannotRemove}</Help>
        {blockers.map((blocker) => <Help key={blocker}>{es.members.blockers[blocker]}</Help>)}
      </>
    );
  }
  if (!asking) return <LinkButton label={es.members.remove} onPress={() => setAsking(true)} />;
  if (!resources.data) return <QueryStatus query={resources} />;
  return (
    <>
      <Help>{es.members.removeHelp}</Help>
      <ResourceList resources={resources.data} />
      {admins.length > 1 && <Chips label={es.members.paymentsGuardian} options={asOptions(admins)} value={guardianId} onChange={setGuardianId} />}
      {share.view}
      <ErrorText>{errorText(remove.error)}</ErrorText>
      <Button
        label={es.members.confirmRemove}
        disabled={remove.isPending || !share.ready}
        onPress={() => remove.mutate({ id: member.id, guardianId, archive: true, split: share.split })}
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
      {canDropRole(member, all) && <LinkButton label={es.members.dropAdmin} disabled={role.isPending} onPress={() => changeRole('member')} />}
      {member.userId !== null && member.role === 'member' && (
        <LinkButton label={es.members.makeAdmin} disabled={role.isPending} onPress={() => changeRole('admin')} />
      )}
      <ErrorText>{errorText(save.error ?? role.error)}</ErrorText>
      {member.id !== me.id && <Exit member={member} household={household} me={me} />}
    </>
  );
}

export default function MemberScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { query, me, isAdmin } = useMembers();
  const member = query.data?.members.find((m) => m.id === id);
  return (
    <Screen back title={member?.name ?? es.members.title}>
      {query.data && me && member && isAdmin ? (
        <MemberForm key={member.id} member={member} household={query.data} me={me} />
      ) : query.data ? (
        <Help>{es.members.unavailable}</Help>
      ) : (
        <QueryStatus query={query} />
      )}
    </Screen>
  );
}
