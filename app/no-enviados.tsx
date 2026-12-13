import { NoEnviados } from '@/features/outbox/NoEnviados';
import { es } from '@/i18n/es';
import { Screen } from '@/ui/controls';
import { InfoButton } from '@/ui/InfoButton';

export default function NoEnviadosScreen() {
  return (
    <Screen back title={es.outbox.title} action={<InfoButton title={es.info.outbox} text={es.outbox.help} />}>
      <NoEnviados />
    </Screen>
  );
}
