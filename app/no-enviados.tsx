import { NoEnviados } from '@/features/outbox/NoEnviados';
import { es } from '@/i18n/es';
import { Screen } from '@/ui/controls';
import { ScreenHelp } from '@/features/help/ScreenHelp';

export default function NoEnviadosScreen() {
  return (
    <Screen back title={es.outbox.title} action={<ScreenHelp id="sin-enviar" />}>
      <NoEnviados />
    </Screen>
  );
}
