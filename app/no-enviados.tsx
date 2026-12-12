import { NoEnviados } from '@/features/outbox/NoEnviados';
import { es } from '@/i18n/es';
import { Screen } from '@/ui/controls';

export default function NoEnviadosScreen() {
  return (
    <Screen back title={es.outbox.title}>
      <NoEnviados />
    </Screen>
  );
}
