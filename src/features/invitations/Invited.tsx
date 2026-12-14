import { useMutation, useQueryClient } from '@tanstack/react-query';
import { SignOutButton } from '@/features/auth/SignOutButton';
import { acceptInvitation, myInvitationsKey, type MyInvitation } from '@/features/invitations/api';
import { changeMyHousehold } from '@/features/household/useMyHousehold';
import { es } from '@/i18n/es';
import { Button, Card, ErrorText, Help, LinkButton, Screen } from '@/ui/controls';
import { ScreenHelp } from '@/features/help/ScreenHelp';

export function Invited({ userId, invitations, onCreateMine }: {
  userId: string | null;
  invitations: MyInvitation[];
  onCreateMine: () => void;
}) {
  const queryClient = useQueryClient();
  const accept = useMutation({
    mutationFn: acceptInvitation,
    onSuccess: (householdId) => changeMyHousehold(queryClient, userId, householdId),
    // Puede haberse anulado y hecho otra.
    onError: () => void queryClient.invalidateQueries({ queryKey: myInvitationsKey(userId) }),
  });
  return (
    <Screen title={es.invitations.invitedTitle} action={<ScreenHelp id="invitacion" />}>
      {invitations.map((invitation) => (
        <InvitationCard key={invitation.id} invitation={invitation} busy={accept.isPending} onAccept={() => accept.mutate(invitation.id)} />
      ))}
      <ErrorText>{accept.isError ? es.invitations.acceptFailed : undefined}</ErrorText>
      <LinkButton label={es.invitations.createMine} disabled={accept.isPending} onPress={onCreateMine} />
      <SignOutButton />
    </Screen>
  );
}

function InvitationCard({ invitation, busy, onAccept }: { invitation: MyInvitation; busy: boolean; onAccept: () => void }) {
  return (
    <Card>
      <Help>{es.invitations.from(invitation.invitedBy, invitation.householdName)}</Help>
      <Button label={es.invitations.accept} disabled={busy} onPress={onAccept} />
    </Card>
  );
}
