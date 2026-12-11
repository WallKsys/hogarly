import { useState } from 'react';
import type { Input } from '@/domain/api';
import type { DateRule } from '@/domain/dateRule';
import { formatAmount, parseAmount } from '@/domain/purchase';
import { SplitChoice } from '@/features/expenses/SplitChoice';
import { useFormData, type FormData } from '@/features/expenses/useFormData';
import { useSplitChoice } from '@/features/expenses/useSplitChoice';
import { saveRecurring, type Recurring } from '@/features/recurring/api';
import { existingSplit } from '@/features/recurring/split';
import { es } from '@/i18n/es';
import { ApiError, errorText } from '@/lib/api';
import { newId } from '@/lib/newId';
import { Button, Chips, ErrorText, Field, Help, InfoRow, LinkButton, YES_NO } from '@/ui/controls';
import { DateRulePicker, defaultRule } from '@/ui/DateRulePicker';
import { QueryStatus } from '@/ui/QueryStatus';
import { useOpenedVersion } from '@/ui/useOpenedVersion';
import { useSave } from '@/ui/useSave';

/** Crear un fijo, o editar uno (`recurring`). Al guardar vuelve con `onDone`. */
export function RecurringForm({ onDone, recurring }: { onDone: () => void; recurring?: Recurring }) {
  const data = useFormData();
  return data.ready ? <RecurringFields data={data} onDone={onDone} {...(recurring && { recurring })} /> : <QueryStatus query={data.pending} />;
}

function RecurringFields({ data, onDone, recurring }: { data: FormData; onDone: () => void; recurring?: Recurring }) {
  const { household, methods, categories, info, me } = data;
  const [id] = useState(() => recurring?.id ?? newId());
  const opened = useOpenedVersion(recurring?.version ?? 1);
  const [concept, setConcept] = useState(recurring?.concept ?? '');
  const [amountText, setAmountText] = useState(recurring ? formatAmount(recurring.estimatedMinor, info.exponent) : '');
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
  const category = categories.find((c) => c.id === categoryId) ?? categories[0]!;
  const split = useSplitChoice({ household, me, method, card });
  const persons = household.members.filter((m) => m.kind === 'person');

  const amountMinor = parseAmount(amountText, info.exponent);
  const nameOk = concept.trim() !== '';
  const splitInput = changeSplit ? split.split() : existingSplit(recurring!);
  const valid = nameOk && amountMinor !== null && splitInput !== null;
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
      dateRule: rule,
      autoConfirm: auto,
      split: splitInput,
      startsOn: recurring?.startsOn ?? info.today,
      ...(recurring?.endsOn && { endsOn: recurring.endsOn }),
    });
  }

  const payerName = household.members.find((m) => m.id === method.payerId)?.name ?? '';
  return (
    <>
      {(opened.changed || stale) && <Help>{es.expenses.changedWhileEditing}</Help>}
      <Field label={es.recurring.name} value={concept} onChangeText={setConcept} maxLength={120} error={concept !== '' && !nameOk ? es.recurring.nameRequired : undefined} />
      <Field
        label={es.recurring.estimated} value={amountText} onChangeText={setAmountText} keyboardType="decimal-pad"
        error={amountText !== '' && amountMinor === null ? es.expenses.amountInvalid : undefined}
      />
      <Chips label={es.expenses.category} options={categories.map((c) => ({ value: c.id, label: c.name }))} value={category.id} onChange={setCategoryId} />
      <Chips label={es.expenses.method} options={methods.map((m) => ({ value: m.id, label: m.name }))} value={method.id} onChange={setMethodId} />
      {method.cards.length > 0 && (
        <Chips
          label={es.expenses.card}
          options={[{ value: '', label: es.expenses.noCard }, ...method.cards.map((c) => ({ value: c.id, label: c.label ?? persons.find((p) => p.id === c.holderId)?.name ?? '' }))]}
          value={card?.id ?? ''}
          onChange={(value) => setCardId(value || null)}
        />
      )}
      {method.payerId === null
        ? <Chips label={es.recurring.paidBy} options={household.members.map((m) => ({ value: m.id, label: m.name }))} value={paidById ?? me.id} onChange={setPaidById} />
        : <InfoRow label={es.expenses.paidByMethod(payerName)} />}
      <DateRulePicker value={rule} today={info.today} onChange={setRule} />
      <Chips label={es.recurring.autoConfirm} options={YES_NO} value={auto ? 'on' : 'off'} onChange={(value) => setAuto(value === 'on')} />
      <Help>{es.recurring.autoHelp}</Help>
      {changeSplit
        ? <SplitChoice {...split.props} />
        : <LinkButton label={es.expenses.changeSplit} onPress={() => setChangeSplit(true)} />}
      {recurring === undefined && <Help>{es.recurring.startsToday}</Help>}
      <ErrorText>{stale ? undefined : errorText(save.error)}</ErrorText>
      <Button label={es.recurring.save} disabled={!valid || save.isPending} onPress={submit} />
      <LinkButton label={es.expenses.cancel} onPress={onDone} />
    </>
  );
}
