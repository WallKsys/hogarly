import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { formatAmount, parseAmount } from '@/domain/purchase';
import { useSession } from '@/features/auth/SessionProvider';
import { fetchHouseholdInfo, householdInfoKey, type HouseholdInfo } from '@/features/expenses/api';
import { DateFields, useDateChoice } from '@/features/expenses/DateChoice';
import { registerPayment, updatePayment, type Payment } from '@/features/payments/api';
import { es } from '@/i18n/es';
import { errorText, isNoSignal } from '@/lib/api';
import { newId } from '@/lib/newId';
import { AmountField, Button, ErrorText, Field, LinkButton } from '@/ui/controls';
import { QueryStatus } from '@/ui/QueryStatus';
import { useSave } from '@/ui/useSave';

/** `saved` dice cómo quedó un pago nuevo; al editar o volver no viene. */
type Props = { fromId: string; toId: string; suggestedMinor: number; payment?: Payment; onDone: (saved?: string) => void };

/** Registrar un pago de `fromId` a `toId`, o editar el que está por confirmar. */
export function PaymentForm(props: Props) {
  const { userId } = useSession();
  const info = useQuery({ queryKey: householdInfoKey(userId), queryFn: fetchHouseholdInfo });
  if (!info.data) return <QueryStatus query={info} />;
  return <Loaded {...props} info={info.data} />;
}

function Loaded({ fromId, toId, suggestedMinor, payment, onDone, info }: Props & { info: HouseholdInfo }) {
  // Un id estable: reintentar después de una respuesta perdida no carga el pago dos veces.
  const [id] = useState(() => payment?.id ?? newId());
  const [amountText, setAmountText] = useState(() => {
    const start = payment?.amountMinor ?? suggestedMinor;
    return start > 0 ? formatAmount(start, info.exponent) : '';
  });
  const [note, setNote] = useState(payment?.note ?? '');
  const date = useDateChoice(info, new Date(), payment?.paidOn);
  const amount = parseAmount(amountText, info.exponent);
  const valid = amount !== null && date.ok;
  const save = useSave(async (_: void) => {
    const fields = { amount: amount!, paidOn: date.date!, ...(note.trim() && { note: note.trim() }) };
    if (payment) {
      await updatePayment({ paymentId: payment.id, version: payment.version, ...fields });
      return undefined;
    }
    return (await registerPayment({ id, fromId, toId, ...fields })).status;
  }, onDone);

  return (
    <>
      <AmountField
        label={es.payments.amount} value={amountText} onChangeText={setAmountText} currency={info.currencyCode}
        error={amountText !== '' && amount === null ? es.expenses.amountInvalid : undefined}
      />
      <DateFields state={date} periodNote={false} />
      <Field label={es.payments.note} value={note} onChangeText={setNote} maxLength={200} />
      <ErrorText>{isNoSignal(save.error) ? es.payments.needsSignal : errorText(save.error)}</ErrorText>
      <Button label={es.payments.save} disabled={!valid || save.isPending} onPress={() => valid && save.mutate()} />
      <LinkButton label={es.payments.back} onPress={() => onDone()} />
    </>
  );
}
