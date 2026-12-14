import { useRouter } from 'expo-router';
import type { LocalDate } from '@/domain/dateRule';
import type { Member } from '@/domain/permissions';
import type { Method } from '@/features/payment-methods/api';
import { MethodForm } from '@/features/payment-methods/MethodForm';
import { MethodPage } from '@/features/payment-methods/MethodPage';
import { es } from '@/i18n/es';
import { ErrorText } from '@/ui/controls';
import { useOpenedVersion } from '@/ui/useOpenedVersion';

/**
 * Guarda con la versión de sus valores. Si alguien cambia el medio mientras se edita (llega el
 * aviso, o guardar dio `stale` y se releyó), el formulario vuelve a empezar con lo nuevo y lo dice.
 */
function EditMethod({ method, members, me, today }: { method: Method; members: Member[]; me: Member; today: LocalDate }) {
  const router = useRouter();
  const edit = useOpenedVersion(method.version);
  return (
    <>
      {edit.changed && <ErrorText>{es.errors.stale}</ErrorText>}
      <MethodForm
        key={method.version}
        method={method}
        members={members}
        me={me}
        today={today}
        onVersion={edit.saved}
        onSaved={() => router.back()}
      />
    </>
  );
}

export default function MethodDataScreen() {
  return (
    <MethodPage help="medio-datos" title={es.methods.data}>
      {({ method, members, me, today }) => <EditMethod key={method.id} method={method} members={members} me={me} today={today} />}
    </MethodPage>
  );
}
