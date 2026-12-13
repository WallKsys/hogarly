import { useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { registration, type PayParty } from '@/domain/payments';
import type { BalanceLine } from '@/features/balances/api';
import type { Payment } from '@/features/payments/api';
import { PaymentCard } from '@/features/payments/PaymentCard';
import { PaymentForm } from '@/features/payments/PaymentForm';
import { es } from '@/i18n/es';
import { formatDate, formatMoney } from '@/i18n/format';
import { BigFigure, Button, Card, Empty, Group, Help, InfoRow, Row, SectionTitle } from '@/ui/controls';

type Props = {
  memberId: string;
  otherId: string;
  meId: string;
  people: (PayParty & { name: string })[];
  nameOf: (id: string) => string;
  currencyCode: string;
  /** La frase del saldo en esta moneda, y cuánto es (positivo: `memberId` debe). */
  heading: string;
  total: number;
  /** Solo lo de esta moneda. */
  lines: BalanceLine[];
  rejected: Payment[];
  payments: Payment[] | undefined;
  /** Con varias monedas cada sección se presenta; con una, la frase y el número van en el bloque. */
  titled: boolean;
};

/** Lo que se deben en una moneda: cuánto, cómo pagarlo y de dónde sale. */
export function CurrencySection({ memberId, otherId, meId, people, nameOf, currencyCode, heading, total, lines, rejected, payments, titled }: Props) {
  const router = useRouter();
  const [paying, setPaying] = useState(false);
  const [saved, setSaved] = useState<string>();
  const money = (minor: number) => formatMoney(Math.abs(minor), currencyCode);
  const counted = lines.filter((l) => !l.pending);
  const pending = lines.filter((l) => l.pending);

  // Quién le pagaría a quién, y si quien mira puede cargarlo.
  const [fromId, toId] = total > 0 ? [memberId, otherId] : [otherId, memberId];
  const can = total === 0 ? null : registration(meId, fromId, toId, people);
  // Se nombra por quien cobra, no por de quién es la vista que se está mirando.
  const payLabel = can === 'pending' ? es.payments.register : toId === meId ? es.payments.received : es.payments.receivedFor(nameOf(toId));
  // Lo ya cargado en ese sentido que espera confirmación: no baja el saldo, pero no hay que cargarlo de nuevo.
  const waiting = pending.filter((l) => l.kind === 'payment' && Math.sign(l.amountMinor) === -Math.sign(total))
    .reduce((sum, l) => sum + Math.abs(l.amountMinor), 0);

  const card = (p: Payment) => <PaymentCard key={p.id} payment={p} meId={meId} people={people} />;
  const row = (l: BalanceLine, index: number) => {
    // Un pago se ve como tarjeta, con sus botones; si todavía no se leyó, queda el renglón.
    const payment = l.kind === 'payment' ? payments?.find((p) => p.id === l.paymentId) : undefined;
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

  const content = (
    <>
      {titled && (total === 0
        // Sin número hay que decir de qué moneda habla.
        ? <Card><Help>{`${heading} · ${currencyCode}`}</Help></Card>
        : <BigFigure label={heading} value={money(total)} />)}
      {saved && <Help>{saved === 'confirmed' ? es.payments.savedConfirmed : es.payments.savedPending}</Help>}
      {can !== null && waiting > 0 && <Help>{es.payments.alreadyPending(money(waiting))}</Help>}
      {can !== null && (paying ? (
        <Card>
          <PaymentForm fromId={fromId} toId={toId} currencyCode={currencyCode} suggestedMinor={Math.max(Math.abs(total) - waiting, 0)} onDone={(status) => { setPaying(false); setSaved(status); }} />
        </Card>
      ) : <Button label={payLabel} onPress={() => { setSaved(undefined); setPaying(true); }} />)}
      {!titled && lines.length === 0 && <Empty>{es.balances.empty}</Empty>}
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
    </>
  );
  // El mismo aire entre bloques que el resto de la pantalla. La View va siempre: si apareciera recién con la
  // segunda moneda, el formulario de pago volvería a montarse y perdería lo escrito.
  return <View {...(titled && { testID: `currency-${currencyCode}` })} style={{ gap: 14 }}>{content}</View>;
}
