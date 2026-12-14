import { useQuery } from '@tanstack/react-query';
import { useEffect, useState, type ReactNode } from 'react';
import { View } from 'react-native';
import { currencyExponent } from '@/domain/currencies';
import type { Input, Output } from '@/contract';
import { parseAmount } from '@/domain/purchase';
import { refundExceeds } from '@/domain/refund';
import { useSession } from '@/features/auth/SessionProvider';
import {
  createRefund, expenseKey, fetchLinkable, fetchPurchase, fetchRefundsOf, linkableKey, refundsKey,
} from '@/features/expenses/api';
import { DateFields, PeriodNote, useDateChoice } from '@/features/expenses/DateChoice';
import { OptionalConcept } from '@/features/expenses/OptionalConcept';
import { Saved } from '@/features/expenses/Saved';
import { MethodPicker } from '@/features/expenses/MethodPicker';
import { SplitSheetRow } from '@/features/expenses/SplitChoice';
import { gridCategories } from '@/features/household/categoryUsage';
import { CurrencyAmountField } from '@/features/household/CurrencyAmountField';
import { useFormData, type FormData } from '@/features/expenses/useFormData';
import { useSplitChoice } from '@/features/expenses/useSplitChoice';
import { es } from '@/i18n/es';
import { formatDate, formatMoney } from '@/i18n/format';
import { errorText, isNoSignal } from '@/lib/api';
import { newId } from '@/lib/newId';
import { CategoryGrid } from '@/features/household/CategoryGrid';
import { Button, ChoiceList, ErrorText, Field, Group, Help, InfoRow, Screen } from '@/ui/controls';
import { QueryStatus } from '@/ui/QueryStatus';
import { SheetRow } from '@/ui/Sheet';
import { useSave } from '@/ui/useSave';
import { ScreenHelp } from '@/features/help/ScreenHelp';

const SEARCH_DELAY_MS = 300;
const NONE = '';

type Props = { title?: string; top: ReactNode; onDone: () => void; refundOf?: string };

/** Un reintegro: de una compra (copia su categoría y reparto) o suelto (se piden como en un gasto). */
export function RefundForm(props: Props) {
  const data = useFormData();
  return data.ready ? <RefundFields data={data} {...props} /> : <Screen back {...(props.title && { title: props.title })} action={<ScreenHelp id="cargar-reintegro" />}>{props.top}<QueryStatus query={data.pending} /></Screen>;
}

function RefundFields({ data, title, top, onDone, refundOf }: Props & { data: FormData }) {
  const { household, methods, categories, usage, info, me } = data;
  const { userId } = useSession();
  const [id] = useState(newId);
  // Con la moneda en la que se escribió: al vincular una compra en otra, ese número no vale.
  const [typed, setTyped] = useState({ text: '', currency: info.currencyCode });
  const [chosen, setChosen] = useState(info.currencyCode);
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
  const category = categories.find((c) => c.id === categoryId) ?? gridCategories(categories, usage, null).shown[0]!;
  const split = useSplitChoice({ household, me, method, card });
  const date = useDateChoice(info);
  const persons = household.members.filter((m) => m.kind === 'person');
  if (result) return <Screen back {...(title && { title })} action={<ScreenHelp id="cargar-reintegro" />}><Saved countsIn={result.countsIn} onDone={onDone} /></Screen>;

  // Vinculado, la moneda es la de la compra; suelto, se elige como en un gasto.
  const currency = from?.currencyCode ?? chosen;
  const money = (minor: number) => formatMoney(minor, currency);
  const amountText = typed.currency === currency ? typed.text : '';
  const amountMinor = parseAmount(amountText, currencyExponent(currency) ?? 2);
  const linked = picked !== null;
  const waiting = linked && !original.data;
  const gone = linked && original.data?.length === 0;
  const exceeds = amountMinor !== null && original.data !== undefined && original.data.length > 0
    && refundExceeds(original.data.reduce((sum, e) => sum + e.amountMinor, 0), (refunds.data ?? []).map((e) => -e.amountMinor), amountMinor);
  const valid = amountMinor !== null && date.ok && !waiting && !gone && (linked || split.ok);

  function submit() {
    if (!valid || amountMinor === null || date.date === null) return;
    const shared = linked ? null : split.split();
    save.mutate({
      id,
      purchasedOn: date.date,
      methodId: method.id,
      ...(card && { cardId: card.id }),
      ...(concept.trim() && { concept: concept.trim() }),
      ...(method.payerId === null && { paidById: paidById ?? from?.paidById ?? me.id }),
      amount: amountMinor,
      // Vinculado también viaja: si la compra cambió de moneda en otro celular, se rechaza en vez de guardar otra cosa.
      currencyCode: currency,
      ...(linked ? { refundOf: picked } : { categoryId: category.id, split: shared! }),
    });
  }

  function changeMethod(nextMethodId: string, nextCardId: string | null) {
    if (nextMethodId !== method.id) setPaidById(null);
    setMethodId(nextMethodId);
    setCardId(nextCardId);
  }

  const payerName = household.members.find((m) => m.id === method.payerId)?.name ?? '';
  const receiverId = paidById ?? from?.paidById ?? me.id;
  const receiver = household.members.find((m) => m.id === receiverId)?.name ?? '';
  const options = [
    { value: NONE, label: es.expenses.noOriginal },
    ...(linkable.data ?? []).map((e) => ({ value: e.purchaseId, label: `${e.concept ?? e.categoryName} · ${formatMoney(e.amountMinor, e.currencyCode)} · ${formatDate(e.purchasedOn)}` })),
  ];
  const originalName = !linked ? es.expenses.noOriginal : from ? from.concept ?? from.categoryName : '';
  return (
    <Screen back {...(title && { title })} action={<ScreenHelp id="cargar-reintegro" />} footer={(
      <>
        <ErrorText>{isNoSignal(save.error) ? es.outbox.refundNeedsSignal : errorText(save.error)}</ErrorText>
        <Button label={es.expenses.saveRefund} disabled={!valid || save.isPending} onPress={submit} />
      </>
    )}>
      {top}
      {refundOf === undefined ? (
        <SheetRow tall label={es.expenses.original} value={originalName}>
          {(close) => (
            <>
              <Field label={es.expenses.searchOriginal} value={search} onChangeText={setSearch} maxLength={60} />
              <ChoiceList
                label={es.expenses.original} options={options} value={picked ?? NONE}
                onChange={(value) => { setPicked(value === NONE ? null : value); close(); }}
              />
              {linkable.data?.length === 0 && query !== '' && <Help>{es.expenses.noMatch}</Help>}
            </>
          )}
        </SheetRow>
      ) : from ? (
        <InfoRow label={`${es.expenses.original}: ${from.concept ?? from.categoryName}`} detail={`${money(from.amountMinor)} · ${formatDate(from.purchasedOn)}`} />
      ) : gone ? <Help>{es.expenses.gone}</Help> : null}
      <CurrencyAmountField
        big label={es.expenses.amount} value={amountText} onChangeText={(text) => setTyped({ text, currency })} currency={currency}
        // Elegirla en el selector conserva el número, como en un gasto.
        {...(!linked && { onCurrency: (code: string) => { setChosen(code); setTyped({ text: amountText, currency: code }); } })}
        error={amountText !== '' && amountMinor === null ? es.expenses.amountInvalid : undefined}
      />
      {exceeds && <Help>{es.expenses.exceeds}</Help>}
      <OptionalConcept value={concept} onChange={setConcept} />
      {!linked && <CategoryGrid categories={categories} usage={usage} value={category.id} onChange={setCategoryId} />}
      <MethodPicker titled label={es.expenses.method} methods={methods} persons={persons} method={method} card={card} onChange={changeMethod} />
      <View testID="datos">
        <Group>
          <DateFields state={date} periodNote={false} />
          {method.payerId === null ? (
            <SheetRow label={es.expenses.receivedBy} value={receiver}>
              {(close) => (
                <ChoiceList
                  label={es.expenses.receivedBy}
                  options={household.members.map((m) => ({ value: m.id, label: m.name }))}
                  value={receiverId}
                  onChange={(value) => { setPaidById(value); close(); }}
                />
              )}
            </SheetRow>
          ) : <InfoRow label={es.expenses.receivedByMethod(payerName)} />}
          {!linked && <SplitSheetRow props={split.props} ok={split.ok} />}
        </Group>
      </View>
      <PeriodNote state={date} />
    </Screen>
  );
}
