import { useState } from 'react';
import { paymentActions, type PayParty } from '@/domain/payments';
import { cancelPayment, confirmPayment, rejectPayment, undoConfirmation, type Payment } from '@/features/payments/api';
import { PaymentForm } from '@/features/payments/PaymentForm';
import { es } from '@/i18n/es';
import { formatDate, formatMoney } from '@/i18n/format';
import { errorText, isNoSignal } from '@/lib/api';
import { Button, Card, ErrorText, Field, Help, InfoRow, LinkButton } from '@/ui/controls';
import { useSave } from '@/ui/useSave';

type Props = {
  payment: Payment;
  meId: string;
  people: (PayParty & { name: string })[];
  /** Dentro de "De dónde sale": cuánto, con el signo contra el total de arriba. */
  shownMinor?: number;
};

/** Un pago y lo que quien mira puede hacer con él. */
export function PaymentCard({ payment, meId, people, shownMinor }: Props) {
  // Lo que se abrió, con su versión: si alguien lo cambia mientras tanto, se rechaza en vez de pisarlo.
  const [open, setOpen] = useState<{ kind: 'edit' | 'reject' | 'cancel'; payment: Payment } | null>(null);
  const [note, setNote] = useState('');
  const save = useSave((send: () => Promise<unknown>) => send(), () => setOpen(null));
  const actions = paymentActions(meId, payment, people);
  const nameOf = (id: string) => people.find((p) => p.id === id)?.name ?? es.balances.exMember;
  const version = { paymentId: payment.id, version: payment.version };
  const busy = save.isPending;
  // Quien cobró lo dice en primera persona; quien confirma por otro, con su nombre.
  const collector = payment.toId === meId ? null : nameOf(payment.toId);
  const start = (kind: 'edit' | 'reject' | 'cancel') => { save.reset(); setOpen({ kind, payment }); };

  const status = payment.status === 'pending' ? es.payments.pending
    : payment.status === 'rejected' ? es.payments.rejected(payment.rejectionNote ?? '') : es.payments.confirmed;
  const detail = [formatDate(payment.paidOn), status, payment.note].filter(Boolean).join(' · ');

  if (open?.kind === 'edit' && actions.includes('edit')) {
    return (
      <Card>
        <PaymentForm fromId={payment.fromId} toId={payment.toId} suggestedMinor={open.payment.amountMinor} currencyCode={open.payment.currencyCode} payment={open.payment} onDone={() => setOpen(null)} />
      </Card>
    );
  }
  return (
    <Card>
      {shownMinor === undefined
        ? <InfoRow label={es.payments.line(nameOf(payment.fromId), nameOf(payment.toId), formatMoney(payment.amountMinor, payment.currencyCode))} detail={detail} />
        : (
          <InfoRow
            label={es.payments.who(nameOf(payment.fromId), nameOf(payment.toId))} detail={detail}
            amount={`${shownMinor < 0 ? '−' : ''}${formatMoney(payment.amountMinor, payment.currencyCode)}`} positive={shownMinor < 0}
          />
        )}
      {open?.kind === 'reject' && actions.includes('reject') ? (
        <>
          <Field label={es.payments.rejectNote} value={note} onChangeText={setNote} maxLength={200} />
          <Button
            label={es.payments.rejectSend} disabled={!note.trim() || busy}
            onPress={() => note.trim() && save.mutate(() => rejectPayment({ paymentId: open.payment.id, version: open.payment.version, note: note.trim() }))}
          />
          <LinkButton label={es.payments.back} onPress={() => setOpen(null)} />
        </>
      ) : open?.kind === 'cancel' && actions.includes('cancel') ? (
        <>
          <Help>{es.payments.cancelAsk}</Help>
          <Button label={es.payments.cancelYes} disabled={busy} onPress={() => save.mutate(() => cancelPayment({ paymentId: open.payment.id, version: open.payment.version }))} />
          <LinkButton label={es.payments.back} onPress={() => setOpen(null)} />
        </>
      ) : (
        <>
          {actions.includes('confirm') && <Button label={es.payments.confirm(collector)} disabled={busy} onPress={() => save.mutate(() => confirmPayment(version))} />}
          {actions.includes('reject') && <LinkButton label={es.payments.reject(collector)} onPress={() => start('reject')} />}
          {actions.includes('edit') && <LinkButton label={es.payments.edit} onPress={() => start('edit')} />}
          {actions.includes('cancel') && <LinkButton label={es.payments.cancel} onPress={() => start('cancel')} />}
          {actions.includes('undo') && <LinkButton label={es.payments.undo} disabled={busy} onPress={() => save.mutate(() => undoConfirmation(version))} />}
        </>
      )}
      <ErrorText>{isNoSignal(save.error) ? es.payments.needsSignal : errorText(save.error)}</ErrorText>
    </Card>
  );
}
