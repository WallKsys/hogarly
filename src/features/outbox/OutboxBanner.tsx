import { useRouter } from 'expo-router';
import { es } from '@/i18n/es';
import { useOutbox } from '@/features/outbox/OutboxProvider';
import { Row } from '@/ui/controls';

/** Lo que quedó sin enviar, a la vista y a un toque de la pantalla "Sin enviar". Sin pendientes no muestra nada. */
export function OutboxBanner() {
  const router = useRouter();
  const { waiting, rejected } = useOutbox();
  const open = () => router.push('/no-enviados');
  return (
    <>
      {waiting > 0 && <Row label={es.outbox.waitingBanner(waiting)} onPress={open} />}
      {rejected > 0 && <Row label={es.outbox.rejectedBanner(rejected)} onPress={open} />}
    </>
  );
}
