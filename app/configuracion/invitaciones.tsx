import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useSession } from '@/features/auth/SessionProvider';
import { createInvitation, fetchPendingInvitations, pendingInvitationsKey, revokeInvitation } from '@/features/invitations/api';
import type { Member } from '@/features/members/members';
import { useMembers } from '@/features/members/useMembers';
import { es } from '@/i18n/es';
import { Button, Chips, ErrorText, Field, Help, InfoRow, LinkButton, Screen } from '@/ui/controls';
import { QueryStatus } from '@/ui/QueryStatus';
import { useSave } from '@/ui/useSave';

const ROLES = [
  { value: 'member', label: es.members.member },
  { value: 'admin', label: es.members.admin },
] as const;
const NOBODY = '';

function InviteForm({ claimable }: { claimable: Member[] }) {
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<'admin' | 'member'>('member');
  const [memberId, setMemberId] = useState(NOBODY);
  const send = useSave(createInvitation, () => {
    setEmail('');
    setMemberId(NOBODY);
  });
  const repeated = (send.error as { code?: string } | null)?.code === '23505';
  return (
    <>
      <Field label={es.invitations.email} value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" />
      <Chips<'admin' | 'member'> label={es.invitations.role} options={ROLES} value={role} onChange={setRole} />
      {claimable.length > 0 && (
        <>
          <Chips
            label={es.invitations.claim}
            options={[{ value: NOBODY, label: es.invitations.nobody }, ...claimable.map((m) => ({ value: m.id, label: m.name }))]}
            value={memberId}
            onChange={setMemberId}
          />
          <Help>{es.invitations.claimHelp}</Help>
        </>
      )}
      <ErrorText>{send.isError ? (repeated ? es.invitations.repeated : es.settings.failed) : undefined}</ErrorText>
      <Button
        label={es.invitations.send}
        disabled={send.isPending || !email.includes('@')}
        onPress={() => send.mutate({ email, role, memberId: memberId || null })}
      />
    </>
  );
}

function Pending() {
  const { userId } = useSession();
  const pending = useQuery({ queryKey: pendingInvitationsKey(userId), queryFn: fetchPendingInvitations });
  const revoke = useSave(revokeInvitation);
  if (!pending.data) return <QueryStatus query={pending} />;
  return (
    <>
      {pending.data.map((invitation) => (
        <InfoRow key={invitation.id} label={invitation.email} detail={invitation.expired ? es.invitations.expired : es.invitations.pending} />
      ))}
      {pending.data.filter((i) => !i.expired).map((i) => (
        <LinkButton key={i.id} label={es.invitations.revoke(i.email)} disabled={revoke.isPending} onPress={() => revoke.mutate(i.id)} />
      ))}
      <ErrorText>{revoke.isError ? es.settings.failed : undefined}</ErrorText>
    </>
  );
}

export default function InvitationsScreen() {
  const { query, isAdmin } = useMembers();
  return (
    <Screen title={es.invitations.title}>
      {!query.data ? <QueryStatus query={query} />
        : !isAdmin ? <Help>{es.members.unavailable}</Help>
        : (
          <>
            <Help>{es.invitations.help}</Help>
            <InviteForm claimable={query.data.members.filter((m) => m.kind === 'person' && m.userId === null)} />
            <Pending />
          </>
        )}
    </Screen>
  );
}
