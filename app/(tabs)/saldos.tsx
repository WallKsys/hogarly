import { Saldos } from '@/features/balances/Saldos';
import { OutboxBanner } from '@/features/outbox/OutboxBanner';
import { es } from '@/i18n/es';
import { Screen } from '@/ui/controls';

export default function SaldosTab() {
  return (
    <Screen title={es.balances.tab}>
      <OutboxBanner />
      <Saldos />
    </Screen>
  );
}
