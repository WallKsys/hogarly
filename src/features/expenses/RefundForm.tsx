import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import type { Input, Output } from '@/domain/api';
import { parseAmount } from '@/domain/purchase';
import { refundExceeds } from '@/domain/refund';
import { useSession } from '@/features/auth/SessionProvider';
import {
  createRefund, expenseKey, fetchLinkable, fetchPurchase, fetchRefundsOf, linkableKey, refundsKey,
} from '@/features/expenses/api';
import { DateFields, useDateChoice } from '@/features/expenses/DateChoice';
import { Saved } from '@/features/expenses/Saved';
import { SplitChoice } from '@/features/expenses/SplitChoice';
import { useFormData, type FormData } from '@/features/expenses/useFormData';
import { useSplitChoice } from '@/features/expenses/useSplitChoice';
import { es } from '@/i18n/es';
import { formatDate, formatMoney } from '@/i18n/format';
import { errorText, isNoSignal } from '@/lib/api';
import { newId } from '@/lib/newId';
import { Button, Chips, ErrorText, Field, Help, InfoRow, LinkButton } from '@/ui/controls';
import { QueryStatus } from '@/ui/QueryStatus';
import { useSave } from '@/ui/useSave';

const SEARCH_DELAY_MS = 300;
const NONE = '';

/** Un reintegro: de una compra (copia su categoría y reparto) o suelto (se piden como en un gasto). */
export function RefundForm({ onDone, refundOf }: { onDone: () => void; refundOf?: string }) {
  const data = useFormData();
  return data.ready ? <RefundFields data={data} onDone={onDone} {...(refundOf && { refundOf })} /> : <QueryStatus query={data.pending} />;
}

function RefundFields({ data, onDone, refundOf }: { data: FormData; onDone: () => void; refundOf?: string }) {
  const { household, methods, categories, info, me } = data;
  const { userId } = useSession();
  const [id] = useState(newId);
  const [amountText, setAmountText] = useState('');
  const [concept, setConcept] = useState('');
  const [methodId, setMethodId] = useState<string | null>(null);
  const [cardId, setCardId] = useState<string | null>(null);
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [paidById, setPaidById] = useState<string | null>(null);
  const [picked, setPicked] = useState<string | null>(refundOf ?? null);
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [result, setResult] = useState<Output<'createRefund'> | null>(null);
  const save = useSave((input: Input<'createRefund'>) => createRefund(input), setResult);

  // La búsqueda espera a que se deje de escribir.
  useEffect(() => {
    const timer = setTimeout(() => setQuery(search.trim()), SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [search]);
  const linkable = useQuery({ queryKey: linkableKey(userId, query), queryFn: () => fetchLinkable(query), enabled: refundOf === undefined });
  const original = useQuery({ queryKey: expenseKey(userId, picked), queryFn: () => fetchPurchase(picked!), enabled: picked !== null });
  const refunds = useQuery({ queryKey: refundsKey(userId, picked), queryFn: () => fetchRefundsOf(picked!), enabled: picked !== null });
  const from = original.data?.[0];

  const method = methods.find((m) => m.id === (methodId ?? from?.methodId)) ?? methods[0]!;
  const card = method.cards.find((c) => c.id === cardId) ?? null;
  const category = categories.find((c) => c.id === categoryId) ?? categories[0]!;
  const split = useSplitChoice({ household, me, method, card });
  const date = useDateChoice(info);
  const persons = household.members.filter((m) => m.kind === 'person');
  if (result) return <Saved countsIn={result.countsIn} onDone={onDone} />;

  const money = (minor: number) => formatMoney(minor, info.currencyCode, info.exponent);
  const amountMinor = parseAmount(amountText, info.exponent);
  const linked = picked !== null;
  const waiting = linked && !original.data;
  const gone = linked && original.data?.length === 0;
  const exceeds = amountMinor !== null && original.data !== undefined && original.data.length > 0
    && refundExceeds(original.data.reduce((sum, e) => sum + e.amountMinor, 0), (refunds.data ?? []).map((e) => -e.amountMinor), amountMinor);
  const valid = amountMinor !== null && date.ok && !waiting && !gone && (linked || split.ok);

  function submit() {
    if (!valid || amountMinor === null || date.date === null) return;
    const chosen = linked ? null : split.split();
    save.mutate({
      id,
      purchasedOn: date.date,
      methodId: method.id,
      ...(card && { cardId: card.id }),
      ...(concept.trim() && { concept: concept.trim() }),
      ...(method.payerId === null && { paidById: paidById ?? from?.paidById ?? me.id }),
      amount: amountMinor,
      ...(linked ? { refundOf: picked } : { categoryId: category.id, split: chosen! }),
    });
  }

  const payerName = household.members.find((m) => m.id === method.payerId)?.name ?? '';
  const options = [
    { value: NONE, label: es.expenses.noOriginal },
    ...(linkable.data ?? []).map((e) => ({ value: e.purchaseId, label: `${e.concept ?? e.categoryName} · ${money(e.amountMinor)} · ${formatDate(e.purchasedOn)}` })),
  ];
  return (
    <>
      {refundOf === undefined ? (
        <>
          <Field label={es.expenses.searchOriginal} value={search} onChangeText={setSearch} maxLength={60} />
          <Chips label={es.expenses.original} options={options} value={picked ?? NONE} onChange={(value) => setPicked(value === NONE ? null : value)} />
          {linkable.data?.length === 0 && query !== '' && <Help>{es.expenses.noMatch}</Help>}
        </>
      ) : from ? (
        <InfoRow label={`${es.expenses.original}: ${from.concept ?? from.categoryName}`} detail={`${money(from.amountMinor)} · ${formatDate(from.purchasedOn)}`} />
      ) : gone ? <Help>{es.expenses.gone}</Help> : null}
      {linked && <Help>{es.expenses.copies}</Help>}
      <Field
        label={es.expenses.amount} value={amountText} onChangeText={setAmountText} keyboardType="decimal-pad"
        error={amountText !== '' && amountMinor === null ? es.expenses.amountInvalid : undefined}
      />
      {exceeds && <Help>{es.expenses.exceeds}</Help>}
      <Field label={es.expenses.concept} value={concept} onChangeText={setConcept} maxLength={120} />
      <Chips label={es.expenses.method} options={methods.map((m) => ({ value: m.id, label: m.name }))} value={method.id} onChange={setMethodId} />
      {method.cards.length > 0 && (
        <Chips
          label={es.expenses.card}
          options={[{ value: '', label: es.expenses.noCard }, ...method.cards.map((c) => ({ value: c.id, label: c.label ?? persons.find((p) => p.id === c.holderId)?.name ?? '' }))]}
          value={card?.id ?? ''}
          onChange={(value) => setCardId(value || null)}
        />
      )}
      <DateFields state={date} />
      {method.payerId === null
        ? <Chips label={es.expenses.receivedBy} options={household.members.map((m) => ({ value: m.id, label: m.name }))} value={paidById ?? from?.paidById ?? me.id} onChange={setPaidById} />
        : <InfoRow label={es.expenses.receivedByMethod(payerName)} />}
      {!linked && (
        <>
          <Chips label={es.expenses.category} options={categories.map((c) => ({ value: c.id, label: c.name }))} value={category.id} onChange={setCategoryId} />
          <SplitChoice {...split.props} />
        </>
      )}
      <ErrorText>{isNoSignal(save.error) ? es.outbox.refundNeedsSignal : errorText(save.error)}</ErrorText>
      <Button label={es.expenses.save} disabled={!valid || save.isPending} onPress={submit} />
      <LinkButton label={es.expenses.cancel} onPress={onDone} />
    </>
  );
}
