import { paymentActions, showsRejected, type PayParty } from '@/domain/payments';
import { PaymentCard } from '@/features/payments/PaymentCard';
import { usePayments } from '@/features/payments/usePayments';
import { es } from '@/i18n/es';
import { SectionTitle } from '@/ui/controls';

type Props = { meId: string; people: (PayParty & { name: string })[]; money: (minor: number) => string };

/** Arriba en Saldos: los pagos que esperan algo mío y mis rechazados recientes. Sin ninguno, no se muestra. */
export function PaymentsSection({ meId, people, money }: Props) {
  const payments = usePayments();
  const now = new Date();
  const shown = (payments.data ?? []).filter((p) =>
    p.status === 'pending' ? paymentActions(meId, p, people).length > 0 : showsRejected(meId, p, people, now));
  // Primero lo que puedo confirmar, después lo mío por confirmar, al final los rechazados.
  const rank = (p: (typeof shown)[number]) => (p.status === 'rejected' ? 2 : paymentActions(meId, p, people).includes('confirm') ? 0 : 1);
  if (shown.length === 0) return null;
  return (
    <>
      <SectionTitle>{es.payments.title}</SectionTitle>
      {[...shown].sort((a, b) => rank(a) - rank(b)).map((p) => <PaymentCard key={p.id} payment={p} meId={meId} people={people} money={money} />)}
    </>
  );
}
