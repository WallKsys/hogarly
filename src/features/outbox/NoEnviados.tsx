import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import type { OutboxItem } from '@/domain/outbox';
import { useSession } from '@/features/auth/SessionProvider';
import { fetchHouseholdInfo, householdInfoKey } from '@/features/expenses/api';
import { es } from '@/i18n/es';
import { formatDate, formatMoney } from '@/i18n/format';
import { ApiError, errorText } from '@/lib/api';
import { useOutbox } from '@/offline/OutboxProvider';
import { Button, Card, Empty, Help, InfoRow, LinkButton } from '@/ui/controls';

/** Los gastos que esperan señal o que la base rechazó, con su estado. Lo rechazado se reintenta o se descarta. */
export function NoEnviados() {
  const { userId } = useSession();
  const { items, flush, retry, discard } = useOutbox();
  const info = useQuery({ queryKey: householdInfoKey(userId), queryFn: fetchHouseholdInfo });
  const [asking, setAsking] = useState<string | null>(null);
  const money = (item: OutboxItem) => (info.data
    ? formatMoney(item.input.amount.minor, item.input.currencyCode ?? info.data.currencyCode)
    : String(item.input.amount.minor));

  if (items.length === 0) return <Empty>{es.outbox.empty}</Empty>;
  return (
    <>
      <Help>{es.outbox.help}</Help>
      <Button label={es.outbox.sendNow} onPress={() => void flush()} />
      {items.map((item) => {
        const state = item.status === 'rejected'
          ? errorText(new ApiError(item.rejection?.key ?? 'unexpected', item.rejection?.reason ? { reason: item.rejection.reason } : {}))
          : es.outbox.waiting;
        return (
          <Card key={item.id}>
            <InfoRow label={item.input.concept || es.outbox.noConcept} detail={[formatDate(item.input.purchasedOn), state].join(' · ')} amount={money(item)} />
            {item.status === 'rejected' && (asking === item.id ? (
              <>
                <Help>{es.outbox.discardAsk}</Help>
                <Button label={es.outbox.discardYes} onPress={() => { setAsking(null); void discard(item.id); }} />
                <LinkButton label={es.expenses.cancel} onPress={() => setAsking(null)} />
              </>
            ) : (
              <>
                <Button label={es.outbox.retry} onPress={() => { void retry(item.id).then(() => flush()); }} />
                <LinkButton label={es.outbox.discard} onPress={() => setAsking(item.id)} />
              </>
            ))}
          </Card>
        );
      })}
    </>
  );
}
