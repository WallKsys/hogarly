import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import type { Member } from '@/domain/permissions';
import { useSession } from '@/features/auth/SessionProvider';
import { createInvitation, fetchInvitations, invitationsKey, revokeInvitation, type Invitation } from '@/features/invitations/api';
import { useMembers } from '@/features/members/useMembers';
import { ApiError } from '@/lib/api';
import { es } from '@/i18n/es';
import { formatDate } from '@/i18n/format';
import { Button, Card, Chips, ErrorText, Field, Group, Help, InfoRow, LinkButton, Screen } from '@/ui/controls';
import { QueryStatus } from '@/ui/QueryStatus';
import { useSave } from '@/ui/useSave';
import { InfoButton } from '@/ui/InfoButton';
import { ScreenHelp } from '@/features/help/ScreenHelp';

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
  const repeated = send.error instanceof ApiError && send.error.key === 'already_exists';
  return (
    <Card>
      <Field label={es.invitations.email} value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" />
      <Chips<'admin' | 'member'> label={es.invitations.role} options={ROLES} value={role} onChange={setRole} />
      {claimable.length > 0 && (
        <>
          <Chips
            label={es.invitations.claim}
            info={<InfoButton title={es.info.claim} text={es.invitations.claimHelp} />}
            options={[{ value: NOBODY, label: es.invitations.nobody }, ...claimable.map((m) => ({ value: m.id, label: m.name }))]}
            value={memberId}
            onChange={setMemberId}
          />
        </>
      )}
      <ErrorText>{send.isError ? (repeated ? es.invitations.repeated : es.settings.failed) : undefined}</ErrorText>
      <Button
        label={es.invitations.send}
        disabled={send.isPending || !email.includes('@')}
        onPress={() => send.mutate({ email, role, memberId: memberId || null })}
      />
    </Card>
  );
}

const InvitationRow = ({ invitation }: { invitation: Invitation }) => (
  <InfoRow label={invitation.email} detail={es.invitations.status[invitation.status](formatDate(invitation.date))} />
);

function Sent() {
  const { userId } = useSession();
  const query = useQuery({ queryKey: invitationsKey(userId), queryFn: fetchInvitations });
  const revoke = useSave(revokeInvitation);
  if (!query.data) return <QueryStatus query={query} />;
  const pending = query.data.filter((i) => i.status === 'pending');
  const past = query.data.filter((i) => i.status !== 'pending');
  return (
    <>
      {pending.length > 0 && (
        <Group>
          {pending.map((i) => (
            <Card key={i.id}>
              <InvitationRow invitation={i} />
              <LinkButton label={es.invitations.revoke(i.email)} disabled={revoke.isPending} onPress={() => revoke.mutate(i.id)} />
            </Card>
          ))}
        </Group>
      )}
      <ErrorText>{revoke.isError ? es.settings.failed : undefined}</ErrorText>
      {past.length > 0 && <Group title={es.invitations.history}>{past.map((i) => <InvitationRow key={i.id} invitation={i} />)}</Group>}
    </>
  );
}

export default function InvitationsScreen() {
  const { query, isAdmin } = useMembers();
  return (
    <Screen back title={es.invitations.title} action={<ScreenHelp id="invitaciones" />}>
      {!query.data ? <QueryStatus query={query} />
        : !isAdmin ? <Help>{es.members.unavailable}</Help>
        : (
          <>
            <Sent />
            <InviteForm claimable={query.data.members.filter((m) => m.kind === 'person' && m.userId === null)} />
          </>
        )}
    </Screen>
  );
}
