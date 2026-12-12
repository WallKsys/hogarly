import { es } from '@/i18n/es';
import { formatDate } from '@/i18n/format';
import { Button, Help, InfoRow } from '@/ui/controls';

/** Lo que se ve al guardar: en qué período cuenta. */
export function Saved({ countsIn, onDone }: { countsIn: { startsOn: string; endsOn: string }; onDone: () => void }) {
  return (
    <>
      <InfoRow label={es.expenses.saved} />
      <Help>{es.expenses.countsIn(formatDate(countsIn.startsOn), formatDate(countsIn.endsOn))}</Help>
      <Button label={es.expenses.done} onPress={onDone} />
    </>
  );
}

/** Lo que se ve al guardar sin señal: queda en el celular y se envía solo. */
export function SavedOffline({ onDone }: { onDone: () => void }) {
  return (
    <>
      <InfoRow label={es.outbox.savedOffline} />
      <Button label={es.expenses.done} onPress={onDone} />
    </>
  );
}
