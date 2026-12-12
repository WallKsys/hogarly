import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { registration, showsRejected } from '@/domain/payments';
import { useSession } from '@/features/auth/SessionProvider';
import { detailKey, fetchDetail, type BalanceLine } from '@/features/balances/api';
import { fetchHouseholdInfo, householdInfoKey } from '@/features/expenses/api';
import { useRoster } from '@/features/balances/useRoster';
import { PaymentCard } from '@/features/payments/PaymentCard';
import { PaymentForm } from '@/features/payments/PaymentForm';
import { usePayments } from '@/features/payments/usePayments';
import { es } from '@/i18n/es';
import { formatDate, formatMoney } from '@/i18n/format';
import { Button, Card, Empty, Group, Help, InfoRow, Row, Screen, SectionTitle } from '@/ui/controls';
import { Hero } from '@/ui/Hero';
import { QueryStatus } from '@/ui/QueryStatus';

/** Lo que `memberId` y `otherId` se deben, renglón por renglón. Los pagos sin confirmar van aparte y no suman. */
export function PairDetail({ memberId, otherId }: { memberId: string; otherId: string }) {
  const router = useRouter();
  const { userId } = useSession();
  const { me, members, people } = useRoster();
  const info = useQuery({ queryKey: householdInfoKey(userId), queryFn: fetchHouseholdInfo });
  const lines = useQuery({ queryKey: detailKey(userId, memberId, otherId), queryFn: () => fetchDetail(memberId, otherId) });
  const payments = usePayments();
  const [paying, setPaying] = useState(false);
  const [saved, setSaved] = useState<string>();

  if (!members.data || !me || !info.data || !lines.data) {
    return (
      <Screen back title={es.balances.tab}>
        <QueryStatus query={[members, info, lines].find((q) => !q.data) ?? lines} />
      </Screen>
    );
  }
  const nameOf = (id: string) => people.find((m) => m.id === id)?.name ?? es.balances.exMember;
  const { currencyCode, exponent } = info.data;
  const money = (minor: number) => formatMoney(Math.abs(minor), currencyCode, exponent);
  const counted = lines.data.filter((l) => !l.pending);
  const pending = lines.data.filter((l) => l.pending);
  const total = counted.reduce((sum, l) => sum + l.amountMinor, 0);
  const other = nameOf(otherId);
  const subject = nameOf(memberId);

  const heading = total === 0 ? (memberId === me.id ? es.balances.detailTotalZero(other) : es.balances.settledThird(subject, other))
    : memberId === me.id ? (total > 0 ? es.balances.detailOwesTo(other) : es.balances.detailOwedBy(other))
    : (total > 0 ? es.balances.owesThird(subject, other) : es.balances.owesThird(other, subject));

  // Quién le pagaría a quién, y si quien mira puede cargarlo.
  const [fromId, toId] = total > 0 ? [memberId, otherId] : [otherId, memberId];
  const can = total === 0 ? null : registration(me.id, fromId, toId, people);
  // Se nombra por quien cobra, no por de quién es la vista que se está mirando.
  const payLabel = can === 'pending' ? es.payments.register : toId === me.id ? es.payments.received : es.payments.receivedFor(nameOf(toId));
  // Lo ya cargado en ese sentido que espera confirmación: no baja el saldo, pero no hay que cargarlo de nuevo.
  const waiting = pending.filter((l) => l.kind === 'payment' && Math.sign(l.amountMinor) === -Math.sign(total))
    .reduce((sum, l) => sum + Math.abs(l.amountMinor), 0);

  const card = (p: NonNullable<typeof payments.data>[number]) => <PaymentCard key={p.id} payment={p} meId={me.id} people={people} money={money} />;
  const pair = [memberId, otherId];
  const rejected = (payments.data ?? []).filter((p) => pair.includes(p.fromId) && pair.includes(p.toId) && showsRejected(me.id, p, people, new Date()));

  const row = (l: BalanceLine, index: number) => {
    // Un pago se ve como tarjeta, con sus botones; si todavía no se leyó, queda el renglón.
    const payment = l.kind === 'payment' ? payments.data?.find((p) => p.id === l.paymentId) : undefined;
    if (payment) return card(payment);
    const title = l.kind === 'payment' ? es.balances.payment : l.concept ?? es.balances.noConcept;
    const amount = `${l.amountMinor < 0 ? '−' : ''}${money(l.amountMinor)}`;
    const detail = [
      formatDate(l.occurredOn),
      l.installmentCount > 1 ? es.balances.installment(l.installmentNumber, l.installmentCount) : null,
      l.kind === 'refund' ? es.balances.refund : null,
    ].filter(Boolean).join(' · ');
    const key = `${l.purchaseId ?? l.paymentId}-${l.installmentNumber}-${index}`;
    return l.purchaseId !== null && l.concept !== null
      ? <Row key={key} label={title} detail={detail} amount={amount} onPress={() => router.push({ pathname: '/gasto/[id]', params: { id: l.purchaseId! } })} />
      : <InfoRow key={key} label={title} detail={detail} amount={amount} />;
  };

  return (
    <Screen back hero={<Hero back title={heading} {...(total !== 0 && { figure: money(total) })} />}>
      {lines.isError && <Help>{es.offline.title}</Help>}
      {saved && <Help>{saved === 'confirmed' ? es.payments.savedConfirmed : es.payments.savedPending}</Help>}
      {can !== null && waiting > 0 && <Help>{es.payments.alreadyPending(money(waiting))}</Help>}
      {can !== null && (paying ? (
        <Card>
          <PaymentForm fromId={fromId} toId={toId} suggestedMinor={Math.max(Math.abs(total) - waiting, 0)} onDone={(status) => { setPaying(false); setSaved(status); }} />
        </Card>
      ) : <Button label={payLabel} onPress={() => { setSaved(undefined); setPaying(true); }} />)}
      {lines.data.length === 0 && <Empty>{es.balances.empty}</Empty>}
      {pending.length > 0 && (
        <>
          <SectionTitle>{es.balances.pendingTitle}</SectionTitle>
          {pending.map(row)}
        </>
      )}
      {counted.length > 0 && <Group title={es.balances.sources}>{counted.map(row)}</Group>}
      {rejected.length > 0 && (
        <>
          <SectionTitle>{es.payments.rejectedTitle}</SectionTitle>
          {rejected.map(card)}
        </>
      )}
    </Screen>
  );
}
