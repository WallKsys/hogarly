import { useState } from 'react';
import { signOut } from '@/features/auth/api';
import { unregisterPushToken } from '@/features/notifications/push';
import { es } from '@/i18n/es';
import { useOutbox } from '@/features/outbox/OutboxProvider';
import { Button, ErrorText, Help, LinkButton } from '@/ui/controls';

export function SignOutButton() {
  const { waiting, rejected, wipe } = useOutbox();
  const pending = waiting + rejected;
  const [failed, setFailed] = useState(false);
  const [asking, setAsking] = useState(false);

  // Primero se borra el token de avisos (sin bloquear) y se cierra la sesión: si cerrar sesión falla, lo guardado se queda.
  async function leave() {
    setAsking(false);
    await unregisterPushToken();
    try {
      await signOut();
    } catch {
      setFailed(true);
      return;
    }
    await wipe().catch(() => {});
  }

  if (asking) {
    return (
      <>
        <Help>{es.outbox.signOutAsk(pending)}</Help>
        <Button label={es.outbox.signOutYes} onPress={() => void leave()} />
        <LinkButton label={es.outbox.signOutBack} onPress={() => setAsking(false)} />
      </>
    );
  }
  return (
    <>
      <LinkButton label={es.home.signOut} onPress={() => (pending > 0 ? setAsking(true) : void leave())} />
      <ErrorText>{failed ? es.home.signOutFailed : undefined}</ErrorText>
    </>
  );
}
