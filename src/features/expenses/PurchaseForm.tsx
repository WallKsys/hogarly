import { useState, type ReactNode } from 'react';
import { View } from 'react-native';
import type { Input, Output } from '@/contract';
import { currencyExponent } from '@/domain/currencies';
import { amountFits, formatAmount, installmentAmounts, parseAmount } from '@/domain/purchase';
import { DateFields, PeriodNote, useDateChoice } from '@/features/expenses/DateChoice';
import { OptionalConcept } from '@/features/expenses/OptionalConcept';
import { RefundForm } from '@/features/expenses/RefundForm';
import { Saved, SavedOffline } from '@/features/expenses/Saved';
import { MethodPicker } from '@/features/expenses/MethodPicker';
import { SplitSheetRow } from '@/features/expenses/SplitChoice';
import { gridCategories } from '@/features/household/categoryUsage';
import { CurrencyAmountField } from '@/features/household/CurrencyAmountField';
import { useFormData, type FormData } from '@/features/expenses/useFormData';
import { useSplitChoice } from '@/features/expenses/useSplitChoice';
import { es } from '@/i18n/es';
import { errorText } from '@/lib/api';
import { newId } from '@/lib/newId';
import { useOutbox } from '@/features/outbox/OutboxProvider';
import { CategoryGrid } from '@/features/household/CategoryGrid';
import { Button, ChoiceList, Chips, ErrorText, Field, Group, Help, InfoRow, Screen, Segmented } from '@/ui/controls';
import { QueryStatus } from '@/ui/QueryStatus';
import { SheetRow } from '@/ui/Sheet';
import { useSave } from '@/ui/useSave';
import { ScreenHelp } from '@/features/help/ScreenHelp';

const KINDS = [
  { value: 'total', label: es.expenses.total },
  { value: 'perInstallment', label: es.expenses.perInstallment },
] as const;

const wholeNumber = (text: string): number | null => (/^\d{1,3}$/.test(text.trim()) ? Number(text) : null);

type Mode = 'purchase' | 'refund' | 'recurring';

type Props = {
  onDone: () => void;
  /** Abre directo un reintegro de esa compra. */
  refundOf?: string;
  start?: 'purchase' | 'recurring';
  /** El formulario de un fijo: lo pone la ruta, así los gastos no dependen de los fijos. */
  recurring: ReactNode;
};

/** La carga del +: un gasto, un reintegro o un fijo. */
export function PurchaseForm({ onDone, refundOf, start = 'purchase', recurring }: Props) {
  const [mode, setMode] = useState<Mode>(refundOf ? 'refund' : start);
  // Sin título repetido: el selector ya dice qué se carga. Desde un gasto no hay selector.
  const title = refundOf ? es.expenses.refund : undefined;
  const top = refundOf ? null : (
    <Segmented
      label={es.expenses.kind}
      options={[
        { value: 'purchase', label: es.expenses.kindExpense }, { value: 'refund', label: es.expenses.refund },
        { value: 'recurring', label: es.expenses.kindRecurring },
      ] as const}
      value={mode}
      onChange={setMode}
    />
  );
  if (mode === 'recurring') return <Screen back action={<ScreenHelp id="cargar-fijo" />}>{top}{recurring}</Screen>;
  return mode === 'purchase'
    ? <NewPurchase {...(title && { title })} top={top} onDone={onDone} />
    : <RefundForm {...(title && { title })} top={top} onDone={onDone} {...(refundOf && { refundOf })} />;
}

type PurchaseProps = { title?: string; top: ReactNode; onDone: () => void };

function NewPurchase(props: PurchaseProps) {
  const data = useFormData();
  return data.ready ? <PurchaseFields data={data} {...props} /> : <Screen back {...(props.title && { title: props.title })} action={<ScreenHelp id="cargar-gasto" />}>{props.top}<QueryStatus query={data.pending} /></Screen>;
}

function PurchaseFields({ data, title, top, onDone }: PurchaseProps & { data: FormData }) {
  const { household, methods, categories, usage, info, me } = data;
  const [id] = useState(newId);
  const [amountText, setAmountText] = useState('');
  // La que se ve al abrir: si la predeterminada cambia mientras tanto, lo escrito no cambia de moneda.
  const [currency, setCurrency] = useState(info.currencyCode);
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
  // Sin elegir, la primera de la grilla.
  const category = categories.find((c) => c.id === categoryId) ?? gridCategories(categories, usage, null).shown[0]!;
  const split = useSplitChoice({ household, me, method, card });
  const date = useDateChoice(info);
  const persons = household.members.filter((m) => m.kind === 'person');
  if (result) {
    return (
      <Screen back {...(title && { title })} action={<ScreenHelp id="cargar-gasto" />}>
        {result.kind === 'sent' ? <Saved countsIn={result.countsIn} onDone={onDone} /> : <SavedOffline onDone={onDone} />}
      </Screen>
    );
  }

  const exponent = currencyExponent(currency) ?? 2;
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
      currencyCode: currency,
      ...(installments && { installments: { count, first: first! } }),
      split: chosen,
    });
  }

  // Lo puesto para un medio no vale para otro: cuotas y quién pagó vuelven al principio.
  function changeMethod(nextMethodId: string, nextCardId: string | null) {
    if (nextMethodId !== method.id) {
      setCountText('1');
      setFirstText('1');
      setKind('total');
      setPaidById(null);
    }
    setMethodId(nextMethodId);
    setCardId(nextCardId);
  }

  const payerName = household.members.find((m) => m.id === method.payerId)?.name ?? '';
  const payer = household.members.find((m) => m.id === (paidById ?? me.id))?.name ?? '';
  const installmentsError = !countOk || !firstOk ? es.expenses.installmentsInvalid : !fits ? es.errors.reasons.amount_too_small : undefined;
  return (
    <Screen back {...(title && { title })} action={<ScreenHelp id="cargar-gasto" />} footer={(
      <>
        <ErrorText>{errorText(save.error)}</ErrorText>
        <Button label={es.expenses.saveExpense} disabled={!valid || save.isPending} onPress={submit} />
      </>
    )}>
      {top}
      <CurrencyAmountField
        big label={es.expenses.amount} value={amountText} onChangeText={setAmountText} currency={currency} onCurrency={setCurrency}
        error={amountText !== '' && amountMinor === null ? es.expenses.amountInvalid : undefined}
      />
      <OptionalConcept value={concept} onChange={setConcept} />
      <CategoryGrid categories={categories} usage={usage} value={category.id} onChange={setCategoryId} />
      <MethodPicker titled methods={methods} persons={persons} method={method} card={card} onChange={changeMethod} />
      <View testID="datos">
        <Group>
          <DateFields state={date} periodNote={false} />
          {method.installments && (
            <SheetRow
              tall
              label={es.expenses.installments}
              value={!countOk ? countText : installments ? es.expenses.installmentsFrom(count, first ?? 1) : es.expenses.noInstallments}
              error={installmentsError}
            >
              {(close) => (
                <>
                  <Field label={es.expenses.installments} value={countText} onChangeText={setCountText} keyboardType="number-pad" maxLength={3}
                    error={countOk ? undefined : es.expenses.installmentsInvalid} />
                  {installments && (
                    <>
                      <Chips label={es.expenses.amountIs} options={KINDS} value={kind} onChange={setKind} />
                      <Field label={es.expenses.firstInstallment} value={firstText} onChangeText={setFirstText} keyboardType="number-pad" maxLength={3}
                        error={firstOk ? undefined : es.expenses.installmentsInvalid} />
                    </>
                  )}
                  <Button label={es.expenses.done} onPress={close} />
                </>
              )}
            </SheetRow>
          )}
          {method.payerId === null ? (
            <SheetRow label={es.expenses.paidBy} value={payer}>
              {(close) => (
                <ChoiceList
                  label={es.expenses.paidBy}
                  options={household.members.map((m) => ({ value: m.id, label: m.name }))}
                  value={paidById ?? me.id}
                  onChange={(value) => { setPaidById(value); close(); }}
                />
              )}
            </SheetRow>
          ) : <InfoRow label={es.expenses.paidByMethod(payerName)} />}
          <SplitSheetRow props={split.props} ok={split.ok} />
        </Group>
      </View>
      <PeriodNote state={date} />
      {preview && fits && (
        <Help>
          {es.expenses.preview(preview.length, (preview.length <= 6 ? preview.map((a) => formatAmount(a, exponent)).join(' · ')
            : `${formatAmount(preview[0]!, exponent)} … ${formatAmount(preview.at(-1)!, exponent)}`))}
        </Help>
      )}
    </Screen>
  );
}
