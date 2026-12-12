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
import { Button, Help, InfoRow, Label, Row } from '@/ui/controls';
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

  if (!members.data || !me || !info.data || !lines.data) return <QueryStatus query={[members, info, lines].find((q) => !q.data) ?? lines} />;
  const nameOf = (id: string) => people.find((m) => m.id === id)?.name ?? es.balances.exMember;
  const { currencyCode, exponent } = info.data;
  const money = (minor: number) => formatMoney(Math.abs(minor), currencyCode, exponent);
  const counted = lines.data.filter((l) => !l.pending);
  const pending = lines.data.filter((l) => l.pending);
  const total = counted.reduce((sum, l) => sum + l.amountMinor, 0);
  const other = nameOf(otherId);
  const subject = nameOf(memberId);

  const heading = total === 0 ? es.balances.detailTotalZero(other)
    : memberId === me.id ? (total > 0 ? es.balances.detailTotalOwes(other, money(total)) : es.balances.detailTotalOwed(other, money(total)))
    : (total > 0 ? es.balances.owes(subject, other, money(total)) : es.balances.owes(other, subject, money(total)));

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
    const detail = [
      `${l.amountMinor < 0 ? '−' : ''}${money(l.amountMinor)}`,
      formatDate(l.occurredOn),
      l.installmentCount > 1 ? es.balances.installment(l.installmentNumber, l.installmentCount) : null,
      l.kind === 'refund' ? es.balances.refund : null,
    ].filter(Boolean).join(' · ');
    const key = `${l.purchaseId ?? l.paymentId}-${l.installmentNumber}-${index}`;
    return l.purchaseId !== null && l.concept !== null
      ? <Row key={key} label={title} detail={detail} onPress={() => router.push({ pathname: '/gasto/[id]', params: { id: l.purchaseId! } })} />
      : <InfoRow key={key} label={title} detail={detail} />;
  };

  return (
    <>
      <Label>{heading}</Label>
      {lines.isError && <Help>{es.offline.title}</Help>}
      {saved && <Help>{saved === 'confirmed' ? es.payments.savedConfirmed : es.payments.savedPending}</Help>}
      {can !== null && waiting > 0 && <Help>{es.payments.alreadyPending(money(waiting))}</Help>}
      {can !== null && (paying
        ? <PaymentForm fromId={fromId} toId={toId} suggestedMinor={Math.max(Math.abs(total) - waiting, 0)} onDone={(status) => { setPaying(false); setSaved(status); }} />
        : <Button label={payLabel} onPress={() => { setSaved(undefined); setPaying(true); }} />)}
      {lines.data.length === 0 && <Help>{es.balances.empty}</Help>}
      {counted.map(row)}
      {pending.length > 0 && (
        <>
          <Label>{es.balances.pendingTitle}</Label>
          {pending.map(row)}
        </>
      )}
      {rejected.length > 0 && (
        <>
          <Label>{es.payments.rejectedTitle}</Label>
          {rejected.map(card)}
        </>
      )}
    </>
  );
}
