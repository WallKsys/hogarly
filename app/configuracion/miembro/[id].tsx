import { useQuery } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { deactivateMember, fetchMemberResources, updateMember } from '@/features/members/api';
import { ResourceList } from '@/features/members/ResourceList';
import { canDropRole, exitBlockers, type Member } from '@/features/members/members';
import { useMembers } from '@/features/members/useMembers';
import type { SplitBasis } from '@/domain/split';
import { es } from '@/i18n/es';
import { Button, Chips, ErrorText, Field, Help, LinkButton, Screen } from '@/ui/controls';
import { QueryStatus } from '@/ui/QueryStatus';
import { useSave } from '@/ui/useSave';

const asOptions = (members: Member[]) => members.map((m) => ({ value: m.id, label: m.name }));

function Exit({ member, all, basis, me }: { member: Member; all: Member[]; basis: SplitBasis; me: Member }) {
  const router = useRouter();
  const blockers = exitBlockers(member, all, basis);
  const admins = all.filter((m) => m.role === 'admin' && m.id !== member.id);
  const [asking, setAsking] = useState(false);
  const [guardianId, setGuardianId] = useState(admins.find((m) => m.id === me.id)?.id ?? admins[0]?.id ?? '');
  const resources = useQuery({ queryKey: ['member-resources', member.id], queryFn: () => fetchMemberResources(member.id), enabled: asking });
  const remove = useSave(deactivateMember, () => router.back());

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
      <ErrorText>{remove.isError ? es.settings.failed : undefined}</ErrorText>
      <Button label={es.members.confirmRemove} disabled={remove.isPending} onPress={() => remove.mutate({ id: member.id, guardianId, archive: true })} />
      <LinkButton label={es.settings.cancel} onPress={() => setAsking(false)} />
    </>
  );
}

function MemberForm({ member, all, basis, me }: { member: Member; all: Member[]; basis: SplitBasis; me: Member }) {
  const router = useRouter();
  const [name, setName] = useState(member.name);
  const [guardianId, setGuardianId] = useState(member.guardianId ?? '');
  const registered = all.filter((m) => m.userId !== null);
  const save = useSave(updateMember, () => router.back());
  const role = useSave(updateMember);
  const changeRole = (next: Member['role']) => role.mutate({ id: member.id, name: member.name, role: next, guardianId: null });

  return (
    <>
      <Field label={es.onboarding.memberName} value={name} onChangeText={setName} maxLength={40} />
      {member.userId === null && (
        <Chips label={es.members.guardian} options={asOptions(registered)} value={guardianId} onChange={setGuardianId} />
      )}
      <Button
        label={es.settings.save}
        disabled={save.isPending || !name.trim()}
        onPress={() => save.mutate({ id: member.id, name, role: member.role, guardianId: member.userId === null ? guardianId : null })}
      />
      {canDropRole(member, all) && <LinkButton label={es.members.dropAdmin} disabled={role.isPending} onPress={() => changeRole('member')} />}
      {member.userId !== null && member.role === 'member' && (
        <LinkButton label={es.members.makeAdmin} disabled={role.isPending} onPress={() => changeRole('admin')} />
      )}
      <ErrorText>{save.isError || role.isError ? es.settings.failed : undefined}</ErrorText>
      {member.id !== me.id && <Exit member={member} all={all} basis={basis} me={me} />}
    </>
  );
}

export default function MemberScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { query, me, isAdmin } = useMembers();
  const member = query.data?.members.find((m) => m.id === id);
  return (
    <Screen title={member?.name ?? es.members.title}>
      {query.data && me && member && isAdmin ? (
        <MemberForm key={member.id} member={member} all={query.data.members} basis={query.data.basis} me={me} />
      ) : query.data ? (
        <Help>{es.members.unavailable}</Help>
      ) : (
        <QueryStatus query={query} />
      )}
    </Screen>
  );
}
