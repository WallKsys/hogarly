import { useState } from 'react';
import type { Input, Output } from '@/domain/api';
import { amountFits, formatAmount, installmentAmounts, parseAmount } from '@/domain/purchase';
import { DateFields, useDateChoice } from '@/features/expenses/DateChoice';
import { RefundForm } from '@/features/expenses/RefundForm';
import { Saved, SavedOffline } from '@/features/expenses/Saved';
import { SplitChoice } from '@/features/expenses/SplitChoice';
import { useFormData, type FormData } from '@/features/expenses/useFormData';
import { useSplitChoice } from '@/features/expenses/useSplitChoice';
import { es } from '@/i18n/es';
import { errorText } from '@/lib/api';
import { newId } from '@/lib/newId';
import { useOutbox } from '@/offline/OutboxProvider';
import { Button, Chips, ErrorText, Field, Help, InfoRow, LinkButton } from '@/ui/controls';
import { QueryStatus } from '@/ui/QueryStatus';
import { useSave } from '@/ui/useSave';

const KINDS = [
  { value: 'total', label: es.expenses.total },
  { value: 'perInstallment', label: es.expenses.perInstallment },
] as const;

const wholeNumber = (text: string): number | null => (/^\d{1,3}$/.test(text.trim()) ? Number(text) : null);

/** Cargar un gasto nuevo o un reintegro. `refundOf` abre directo un reintegro de esa compra. */
export function PurchaseForm({ onDone, refundOf }: { onDone: () => void; refundOf?: string }) {
  const [mode, setMode] = useState<'purchase' | 'refund'>(refundOf ? 'refund' : 'purchase');
  return (
    <>
      {!refundOf && (
        <Chips
          label={es.expenses.kind}
          options={[{ value: 'purchase', label: es.expenses.add }, { value: 'refund', label: es.expenses.refund }]}
          value={mode}
          onChange={setMode}
        />
      )}
      {mode === 'refund' ? <RefundForm onDone={onDone} {...(refundOf && { refundOf })} /> : <NewPurchase onDone={onDone} />}
    </>
  );
}

function NewPurchase({ onDone }: { onDone: () => void }) {
  const data = useFormData();
  return data.ready ? <PurchaseFields data={data} onDone={onDone} /> : <QueryStatus query={data.pending} />;
}

function PurchaseFields({ data, onDone }: { data: FormData; onDone: () => void }) {
  const { household, methods, categories, info, me } = data;
  const [id] = useState(newId);
  const [amountText, setAmountText] = useState('');
  const [concept, setConcept] = useState('');
  const [methodId, setMethodId] = useState<string | null>(null);
  const [cardId, setCardId] = useState<string | null>(null);
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [countText, setCountText] = useState('1');
  const [kind, setKind] = useState<'total' | 'perInstallment'>('total');
  const [firstText, setFirstText] = useState('1');
  const [paidById, setPaidById] = useState<string | null>(null);
  const [result, setResult] = useState<{ kind: 'sent'; countsIn: Output<'createPurchase'>['countsIn'] } | { kind: 'queued' } | null>(null);
  const outbox = useOutbox();
  const save = useSave(async (input: Input<'createPurchase'>) => {
    // Con señal sale al instante; sin señal queda guardada en el celular y se envía sola.
    const sent = await outbox.submit({ op: 'createPurchase', input });
    if (sent.kind === 'rejected') throw sent.error;
    return sent.kind === 'sent' ? { kind: 'sent' as const, countsIn: (sent.output as Output<'createPurchase'>).countsIn } : sent;
  }, setResult);

  const method = methods.find((m) => m.id === methodId) ?? methods[0]!;
  const card = method.cards.find((c) => c.id === cardId) ?? null;
  const category = categories.find((c) => c.id === categoryId) ?? categories[0]!;
  const split = useSplitChoice({ household, me, method, card });
  const date = useDateChoice(info);
  const persons = household.members.filter((m) => m.kind === 'person');
  if (result) return result.kind === 'sent' ? <Saved countsIn={result.countsIn} onDone={onDone} /> : <SavedOffline onDone={onDone} />;

  const exponent = info.exponent;
  const amountMinor = parseAmount(amountText, exponent);
  const count = method.installments ? wholeNumber(countText) : 1;
  const countOk = count !== null && count >= 1 && count <= 120;
  const first = countOk && count > 1 ? wholeNumber(firstText) : 1;
  const firstOk = first !== null && countOk && first >= 1 && first <= count;
  const installments = countOk && count > 1;

  const fits = amountMinor === null || !countOk || amountFits({ kind: installments ? kind : 'total', minor: amountMinor }, count);
  const valid = amountMinor !== null && countOk && firstOk && fits && date.ok && split.ok;
  const preview = amountMinor !== null && installments
    ? installmentAmounts({ kind, minor: amountMinor }, count)
    : null;

  function submit() {
    const chosen = split.split();
    if (!valid || amountMinor === null || date.date === null || chosen === null) return;
    save.mutate({
      id,
      purchasedOn: date.date,
      methodId: method.id,
      ...(card && { cardId: card.id }),
      categoryId: category.id,
      ...(concept.trim() && { concept: concept.trim() }),
      ...(method.payerId === null && { paidById: paidById ?? me.id }),
      amount: { kind: installments ? kind : 'total', minor: amountMinor },
      ...(installments && { installments: { count, first: first! } }),
      split: chosen,
    });
  }

  const payerName = household.members.find((m) => m.id === method.payerId)?.name ?? '';
  return (
    <>
      <Field
        label={es.expenses.amount} value={amountText} onChangeText={setAmountText} keyboardType="decimal-pad"
        error={amountText !== '' && amountMinor === null ? es.expenses.amountInvalid : undefined}
      />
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
      <Chips label={es.expenses.category} options={categories.map((c) => ({ value: c.id, label: c.name }))} value={category.id} onChange={setCategoryId} />
      <DateFields state={date} />
      {method.installments && (
        <>
          <Field
            label={es.expenses.installments} value={countText} onChangeText={setCountText} keyboardType="number-pad" maxLength={3}
            error={countOk ? undefined : es.expenses.installmentsInvalid}
          />
          {installments && (
            <>
              <Chips label={es.expenses.amountIs} options={KINDS} value={kind} onChange={setKind} />
              <Field label={es.expenses.firstInstallment} value={firstText} onChangeText={setFirstText} keyboardType="number-pad" maxLength={3}
                error={firstOk ? undefined : es.expenses.installmentsInvalid} />
            </>
          )}
          {!fits && <ErrorText>{es.errors.reasons.amount_too_small}</ErrorText>}
          {preview && fits && (
            <Help>
              {es.expenses.preview(preview.length, (preview.length <= 6 ? preview.map((a) => formatAmount(a, exponent)).join(' · ')
                : `${formatAmount(preview[0]!, exponent)} … ${formatAmount(preview.at(-1)!, exponent)}`))}
            </Help>
          )}
        </>
      )}
      {method.payerId === null
        ? <Chips label={es.expenses.paidBy} options={household.members.map((m) => ({ value: m.id, label: m.name }))} value={paidById ?? me.id} onChange={setPaidById} />
        : <InfoRow label={es.expenses.paidByMethod(payerName)} />}
      <SplitChoice {...split.props} />
      <ErrorText>{errorText(save.error)}</ErrorText>
      <Button label={es.expenses.save} disabled={!valid || save.isPending} onPress={submit} />
      <LinkButton label={es.expenses.cancel} onPress={onDone} />
    </>
  );
}
