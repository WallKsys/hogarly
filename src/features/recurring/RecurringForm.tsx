import { useState } from 'react';
import { currencyExponent } from '@/domain/currencies';
import type { Input } from '@/contract';
import type { DateRule } from '@/domain/dateRule';
import { formatAmount, parseAmount } from '@/domain/purchase';
import { MethodPicker } from '@/features/expenses/MethodPicker';
import { SplitSheetRow } from '@/features/expenses/SplitChoice';
import { useFormData, type FormData } from '@/features/expenses/useFormData';
import { useSplitChoice } from '@/features/expenses/useSplitChoice';
import { gridCategories } from '@/features/household/categoryUsage';
import { CurrencyAmountField } from '@/features/household/CurrencyAmountField';
import { saveRecurring, type Recurring } from '@/features/recurring/api';
import { ruleText } from '@/features/recurring/ruleText';
import { existingSplit } from '@/features/recurring/split';
import { es } from '@/i18n/es';
import { ApiError, errorText } from '@/lib/api';
import { newId } from '@/lib/newId';
import { CategoryGrid } from '@/features/household/CategoryGrid';
import { Button, ChoiceList, ErrorText, Field, Help, InfoRow, Label, LinkButton, Segmented, YES_NO } from '@/ui/controls';
import { DateRulePicker, defaultRule } from '@/ui/DateRulePicker';
import { QueryStatus } from '@/ui/QueryStatus';
import { SheetRow } from '@/ui/Sheet';
import { useOpenedVersion } from '@/ui/useOpenedVersion';
import { useSave } from '@/ui/useSave';
import { InfoButton } from '@/ui/InfoButton';

/** Crear un fijo, o editar uno (`recurring`). Al guardar vuelve con `onDone`. */
export function RecurringForm({ onDone, recurring }: { onDone: () => void; recurring?: Recurring }) {
  const data = useFormData();
  return data.ready ? <RecurringFields data={data} onDone={onDone} {...(recurring && { recurring })} /> : <QueryStatus query={data.pending} />;
}

function RecurringFields({ data, onDone, recurring }: { data: FormData; onDone: () => void; recurring?: Recurring }) {
  const { household, methods, categories, usage, info, me } = data;
  const [id] = useState(() => recurring?.id ?? newId());
  const opened = useOpenedVersion(recurring?.version ?? 1);
  const [concept, setConcept] = useState(recurring?.concept ?? '');
  // Un fijo existente se edita en su moneda; uno nuevo nace en la que se ve al abrir.
  const [currency, setCurrency] = useState(recurring?.currencyCode ?? info.currencyCode);
  const exponent = currencyExponent(currency) ?? 2;
  const saved = recurring ? formatAmount(recurring.estimatedMinor, currencyExponent(recurring.currencyCode) ?? 2) : '';
  const [amountText, setAmountText] = useState(saved);
  const [categoryId, setCategoryId] = useState(recurring?.categoryId ?? null);
  const [methodId, setMethodId] = useState(recurring?.methodId ?? null);
  const [cardId, setCardId] = useState<string | null>(recurring?.cardId ?? null);
  const [paidById, setPaidById] = useState<string | null>(recurring?.paidById ?? null);
  const [rule, setRule] = useState<DateRule>(recurring?.dateRule ?? defaultRule('day_of_month'));
  const [auto, setAuto] = useState(recurring?.autoConfirm ?? false);
  const [changeSplit, setChangeSplit] = useState(recurring === undefined);
  const save = useSave(
    async (input: Input<'saveRecurring'>) => opened.saved((await saveRecurring(input)).version),
    onDone,
  );

  const method = methods.find((m) => m.id === methodId) ?? methods[0]!;
  const card = method.cards.find((c) => c.id === cardId) ?? null;
  const category = categories.find((c) => c.id === categoryId) ?? gridCategories(categories, usage, null).shown[0]!;
  // Archivada la que tenía, no se cambia sola por otra: hay que elegirla.
  const archived = recurring !== undefined && categoryId === recurring.categoryId && !categories.some((c) => c.id === categoryId);
  const split = useSplitChoice({ household, me, method, card });
  const persons = household.members.filter((m) => m.kind === 'person');

  const amountMinor = parseAmount(amountText, exponent);
  const nameOk = concept.trim() !== '';
  const splitInput = changeSplit ? split.split() : existingSplit(recurring!);
  const valid = nameOk && amountMinor !== null && splitInput !== null && !archived;
  const stale = save.error instanceof ApiError && save.error.key === 'stale';

  function submit() {
    if (!valid || amountMinor === null || splitInput === null) return;
    save.mutate({
      id,
      ...(recurring && { version: recurring.version }),
      concept: concept.trim(),
      categoryId: category.id,
      methodId: method.id,
      ...(card && { cardId: card.id }),
      ...(method.payerId === null && { paidById: paidById ?? me.id }),
      estimated: amountMinor,
      currencyCode: currency,
      dateRule: rule,
      autoConfirm: auto,
      split: splitInput,
      startsOn: recurring?.startsOn ?? info.today,
      ...(recurring?.endsOn && { endsOn: recurring.endsOn }),
    });
  }

  function changeCurrency(code: string) {
    // El estimado que ya existe no pasa de una moneda a otra: se escribe de nuevo.
    if (recurring && code !== currency) setAmountText(code === recurring.currencyCode ? saved : '');
    setCurrency(code);
  }

  function changeMethod(nextMethodId: string, nextCardId: string | null) {
    setMethodId(nextMethodId);
    setCardId(nextCardId);
  }
  // Tocar algo adentro de la hoja reemplaza el reparto que tenía.
  const touching = <A extends unknown[]>(change: (...args: A) => void) => (...args: A) => { setChangeSplit(true); change(...args); };

  const payerName = household.members.find((m) => m.id === method.payerId)?.name ?? '';
  const payerId = paidById ?? me.id;
  return (
    <>
      {(opened.changed || stale) && <Help>{es.expenses.changedWhileEditing}</Help>}
      <CurrencyAmountField
        label={es.recurring.estimated} value={amountText} onChangeText={setAmountText} currency={currency} onCurrency={changeCurrency}
        error={amountText !== '' && amountMinor === null ? es.expenses.amountInvalid : undefined}
      />
      <Field label={es.recurring.name} value={concept} onChangeText={setConcept} maxLength={120} error={concept !== '' && !nameOk ? es.recurring.nameRequired : undefined} />
      <CategoryGrid categories={categories} usage={usage} value={archived ? '' : category.id} onChange={setCategoryId} />
      <ErrorText>{archived ? es.recurring.archivedCategory(recurring.categoryName) : undefined}</ErrorText>
      <MethodPicker methods={methods} persons={persons} method={method} card={card} onChange={changeMethod} />
      {method.payerId === null ? (
        <SheetRow label={es.recurring.paidBy} value={household.members.find((m) => m.id === payerId)?.name ?? ''}>
          {(close) => (
            <ChoiceList
              label={es.recurring.paidBy}
              options={household.members.map((m) => ({ value: m.id, label: m.name }))}
              value={payerId}
              onChange={(value) => { setPaidById(value); close(); }}
            />
          )}
        </SheetRow>
      ) : <InfoRow label={es.expenses.paidByMethod(payerName)} />}
      <SheetRow label={es.expenses.date} value={ruleText(rule)}>
        {(close) => (
          <>
            <DateRulePicker value={rule} today={info.today} onChange={setRule} />
            <Button label={es.expenses.done} onPress={close} />
          </>
        )}
      </SheetRow>
      <SplitSheetRow
        ok={split.ok}
        unchanged={!changeSplit}
        props={{
          ...split.props,
          scope: changeSplit ? split.props.scope : null,
          onScope: touching(split.props.onScope), onPersonal: touching(split.props.onPersonal),
          onBasis: touching(split.props.onBasis), onRow: touching(split.props.onRow),
        }}
      />
      <Label info={<InfoButton title={es.info.auto} text={es.recurring.autoHelp} />}>{es.recurring.autoConfirm}</Label>
      <Segmented label={es.recurring.autoConfirm} options={YES_NO} value={auto ? 'on' : 'off'} onChange={(value) => setAuto(value === 'on')} />
      {recurring === undefined && <Help>{es.recurring.startsToday}</Help>}
      <ErrorText>{stale ? undefined : errorText(save.error)}</ErrorText>
      <Button label={es.recurring.save} disabled={!valid || save.isPending} onPress={submit} />
      {/* Uno nuevo se carga desde el +, que ya tiene la flecha para volver. */}
      {recurring && <LinkButton label={es.expenses.cancel} onPress={onDone} />}
    </>
  );
}
