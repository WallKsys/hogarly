import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import type { Input, Output } from '@/contract';
import { currencyExponent } from '@/domain/currencies';
import { canEditExpense } from '@/domain/permissions';
import { formatAmount, parseAmount } from '@/domain/purchase';
import { useSession } from '@/features/auth/SessionProvider';
import { fetchHouseholdInfo, householdInfoKey } from '@/features/expenses/api';
import { Saved } from '@/features/expenses/Saved';
import { CurrencyAmountField } from '@/features/household/CurrencyAmountField';
import { useMembers } from '@/features/members/useMembers';
import { confirmOccurrence, fetchOccurrence, fetchRecurring, occurrenceKey, recurringKey } from '@/features/recurring/api';
import { es } from '@/i18n/es';
import { formatDate } from '@/i18n/format';
import { errorText } from '@/lib/api';
import { Button, ErrorText, Help, InfoRow, LinkButton, Segmented, YES_NO } from '@/ui/controls';
import { QueryStatus } from '@/ui/QueryStatus';
import { useSave } from '@/ui/useSave';
import { Gone } from '@/ui/Gone';

/** Confirmar la ocurrencia de un fijo: con la estimación o con otro monto, y si cambia la estimación futura. */
export function ConfirmOccurrence({ occurrenceId, onDone }: { occurrenceId: string; onDone: () => void }) {
  const { userId } = useSession();
  const occurrence = useQuery({ queryKey: occurrenceKey(userId, occurrenceId), queryFn: () => fetchOccurrence(occurrenceId) });
  const recurring = useQuery({ queryKey: recurringKey(userId), queryFn: fetchRecurring });
  const info = useQuery({ queryKey: householdInfoKey(userId), queryFn: fetchHouseholdInfo });
  const { query: members, me } = useMembers();
  const [amountText, setAmountText] = useState<string | null>(null);
  const [chosen, setChosen] = useState<string | null>(null);
  const [updateEstimate, setUpdateEstimate] = useState(false);
  const [result, setResult] = useState<Output<'confirmOccurrence'> | null>(null);
  // Si mientras tanto cambian la moneda del fijo, lo escrito era de la anterior: se descarta y se avisa.
  const [seenCurrency, setSeenCurrency] = useState<string>();
  const [switched, setSwitched] = useState(false);
  const currentCurrency = occurrence.data?.currencyCode;
  if (currentCurrency !== undefined && currentCurrency !== seenCurrency) {
    setSeenCurrency(currentCurrency);
    if (seenCurrency !== undefined) {
      setAmountText(null);
      setChosen(null);
      setUpdateEstimate(false);
      setSwitched(true);
    }
  }
  const save = useSave((input: Input<'confirmOccurrence'>) => confirmOccurrence(input), setResult);

  if (!recurring.data || !info.data || !members.data || occurrence.data === undefined) {
    return <QueryStatus query={[occurrence, recurring, info, members].find((q) => q.data === undefined) ?? occurrence} />;
  }
  if (result) return <Saved countsIn={result.countsIn} onDone={onDone} />;
  const found = occurrence.data;
  const fijo = found ? recurring.data.find((r) => r.id === found.recurringId) : undefined;
  if (!found || !fijo) return <Gone>{es.recurring.gone}</Gone>;
  if (found.status !== 'pending') return <Help>{es.errors.reasons.occurrence_done}</Help>;

  const author = members.data.members.find((m) => m.id === fijo.createdById);
  const canEdit = me !== undefined && (author ? canEditExpense(me, author, fijo.scope) : me.role === 'admin');
  // La de la ocurrencia, no la predeterminada del hogar. Otra vale solo para esta vez.
  const currency = chosen ?? found.currencyCode;
  const other = currency !== found.currencyCode;
  const exponent = currencyExponent(currency) ?? 2;
  const estimate = other ? '' : formatAmount(found.estimatedMinor, exponent);
  const text = amountText ?? estimate;
  const amountMinor = parseAmount(text, exponent);
  const changed = !other && amountMinor !== null && amountMinor !== found.estimatedMinor;
  // En otra moneda, el monto que ya estaba no vale: se escribe de nuevo, y al volver vuelve la estimación.
  const changeCurrency = (code: string) => {
    if (code === currency) return;
    setAmountText(code === found.currencyCode ? null : '');
    setChosen(code);
  };

  return (
    <>
      {switched && <Help>{es.expenses.changedWhileEditing}</Help>}
      <InfoRow label={fijo.concept} detail={`${es.recurring.expected} ${formatDate(found.expectedOn)}`} />
      <CurrencyAmountField
        label={es.recurring.amountThisTime} value={text} onChangeText={setAmountText} currency={currency} onCurrency={changeCurrency}
        error={text !== '' && amountMinor === null ? es.expenses.amountInvalid : undefined}
      />
      {changed && (
        <>
          <Help>{es.recurring.updateEstimate}</Help>
          <Segmented label={es.recurring.updateEstimate} options={YES_NO} value={updateEstimate ? 'on' : 'off'} onChange={(value) => setUpdateEstimate(value === 'on')} />
        </>
      )}
      <ErrorText>{errorText(save.error)}</ErrorText>
      {canEdit && (
        <Button
          label={es.recurring.confirmNow} disabled={amountMinor === null || save.isPending}
          // Viaja siempre lo que se ve: si el fijo cambió en otro celular, no se completa con lo del servidor.
          onPress={() => amountMinor !== null && save.mutate({
            occurrenceId, amount: amountMinor, currencyCode: currency, ...(changed && updateEstimate && { updateEstimate: true }),
          })}
        />
      )}
      <LinkButton label={es.expenses.cancel} onPress={onDone} />
    </>
  );
}
