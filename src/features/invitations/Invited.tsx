import { useMutation, useQueryClient } from '@tanstack/react-query';
import { SignOutButton } from '@/features/auth/SignOutButton';
import { acceptInvitation, type MyInvitation } from '@/features/invitations/api';
import { myHouseholdKey } from '@/features/household/useMyHousehold';
import { es } from '@/i18n/es';
import { Button, ErrorText, Help, LinkButton, Screen } from '@/ui/controls';

export function Invited({ userId, invitations, onCreateMine }: {
  userId: string | null;
  invitations: MyInvitation[];
  onCreateMine: () => void;
}) {
  const queryClient = useQueryClient();
  const accept = useMutation({
    mutationFn: acceptInvitation,
    onSuccess: async (householdId) => {
      await queryClient.cancelQueries({ queryKey: myHouseholdKey(userId) });
      queryClient.setQueryData(myHouseholdKey(userId), householdId);
    },
  });
  return (
    <Screen title={es.invitations.invitedTitle}>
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
    <>
      <Help>{es.invitations.from(invitation.invitedBy, invitation.householdName)}</Help>
      <Button label={es.invitations.accept} disabled={busy} onPress={onAccept} />
    </>
  );
}
