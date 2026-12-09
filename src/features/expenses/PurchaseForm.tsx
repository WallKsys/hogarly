import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { addDays, parseDate, type LocalDate } from '@/domain/dateRule';
import { proposeParticipants, type Scope } from '@/domain/expenseSplit';
import { formatAmount, installmentAmounts, parseAmount } from '@/domain/purchase';
import { checkSplit, type SplitBasis } from '@/domain/split';
import type { Input, Output } from '@/domain/api';
import { useSession } from '@/features/auth/SessionProvider';
import { createPurchase, fetchHouseholdInfo, householdInfoKey } from '@/features/expenses/api';
import { categoriesKey, fetchCategories } from '@/features/household/categories';
import { useMembers } from '@/features/members/useMembers';
import { fetchMethods, methodsKey } from '@/features/payment-methods/api';
import { es } from '@/i18n/es';
import { formatDate } from '@/i18n/format';
import { errorText } from '@/lib/api';
import { newId } from '@/lib/newId';
import { Button, Chips, ErrorText, Field, Help, InfoRow, LinkButton } from '@/ui/controls';
import { QueryStatus } from '@/ui/QueryStatus';
import { rowValue, SplitEditor, type SplitRow } from '@/ui/SplitEditor';
import { useSave } from '@/ui/useSave';

type DateChoice = 'today' | 'yesterday' | 'other';
type RowState = Partial<Pick<SplitRow, 'participates' | 'percentText'>>;

const DATES = [
  { value: 'today', label: es.expenses.today },
  { value: 'yesterday', label: es.expenses.yesterday },
  { value: 'other', label: es.expenses.otherDate },
] as const;
const SCOPES = [
  { value: 'common', label: es.expenses.common },
  { value: 'partial', label: es.expenses.partial },
  { value: 'personal', label: es.expenses.personal },
] as const;
const KINDS = [
  { value: 'total', label: es.expenses.total },
  { value: 'perInstallment', label: es.expenses.perInstallment },
] as const;

const wholeNumber = (text: string): number | null => (/^\d{1,3}$/.test(text.trim()) ? Number(text) : null);

export function PurchaseForm({ onDone }: { onDone: () => void }) {
  const { userId } = useSession();
  const { query: membersQuery, me } = useMembers();
  const methodsQuery = useQuery({ queryKey: methodsKey(userId), queryFn: fetchMethods });
  const categoriesQuery = useQuery({ queryKey: categoriesKey(userId), queryFn: fetchCategories });
  const infoQuery = useQuery({ queryKey: householdInfoKey(userId), queryFn: fetchHouseholdInfo });

  const [id] = useState(newId);
  const [amountText, setAmountText] = useState('');
  const [concept, setConcept] = useState('');
  const [methodId, setMethodId] = useState<string | null>(null);
  const [cardId, setCardId] = useState<string | null>(null);
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [dateChoice, setDateChoice] = useState<DateChoice>('today');
  const [dateText, setDateText] = useState('');
  const [countText, setCountText] = useState('1');
  const [kind, setKind] = useState<'total' | 'perInstallment'>('total');
  const [firstText, setFirstText] = useState('1');
  const [paidById, setPaidById] = useState<string | null>(null);
  const [userScope, setUserScope] = useState<Scope | null>(null);
  const [personalId, setPersonalId] = useState<string | null>(null);
  const [basis, setBasis] = useState<SplitBasis>('equal');
  const [rowStates, setRowStates] = useState<Record<string, RowState>>({});
  const [result, setResult] = useState<Output<'createPurchase'> | null>(null);
  const save = useSave((input: Input<'createPurchase'>) => createPurchase(input), setResult);

  const household = membersQuery.data;
  const methods = methodsQuery.data;
  const categories = categoriesQuery.data;
  const info = infoQuery.data;
  if (!household || !methods || !categories || !info || !me || methods.length === 0 || categories.length === 0) {
    const pending = [membersQuery, methodsQuery, categoriesQuery, infoQuery].find((q) => !q.data) ?? membersQuery;
    return <QueryStatus query={pending} />;
  }

  if (result) {
    return (
      <>
        <InfoRow label={es.expenses.saved} />
        <Help>{es.expenses.countsIn(formatDate(result.countsIn.startsOn), formatDate(result.countsIn.endsOn))}</Help>
        <Button label={es.expenses.done} onPress={onDone} />
      </>
    );
  }

  const exponent = info.exponent;
  const method = methods.find((m) => m.id === methodId) ?? methods[0]!;
  const card = method.cards.find((c) => c.id === cardId) ?? null;
  const category = categories.find((c) => c.id === categoryId) ?? categories[0]!;
  const persons = household.members.filter((m) => m.kind === 'person');

  // Lo que propone el medio (o la tarjeta); siempre se puede cambiar.
  const mode = card?.splitMode ?? method.splitMode;
  const proposal = proposeParticipants({
    mode, assignedId: card?.splitMode ? card.assignedId : method.assignedId, cardHolderId: card?.holderId ?? null, creatorId: me.id,
    household: { basis: household.basis, members: persons.map((p) => ({ id: p.id, weight: p.weight })) },
  });
  const proposedScope: Scope | null = mode === 'household_rule' ? 'common' : proposal ? 'personal' : null;
  const scope = userScope ?? proposedScope;
  const personal = personalId ?? (mode !== 'household_rule' && proposal ? proposal[0]!.memberId : null);

  const amountMinor = parseAmount(amountText, exponent);
  const count = method.installments ? wholeNumber(countText) : 1;
  const countOk = count !== null && count >= 1 && count <= 120;
  const first = countOk && count > 1 ? wholeNumber(firstText) : 1;
  const firstOk = first !== null && countOk && first >= 1 && first <= count;
  const installments = countOk && count > 1;

  const date: LocalDate | null = dateChoice === 'today' ? info.today : dateChoice === 'yesterday' ? addDays(info.today, -1) : parseDate(dateText);
  const dateError = dateChoice !== 'other' || dateText === '' ? undefined
    : date === null ? es.expenses.invalidDate : date > info.today ? es.expenses.futureDate : undefined;
  const dateOk = date !== null && date <= info.today;

  const rows: SplitRow[] = persons.map((p) => ({
    id: p.id, label: p.name, participates: rowStates[p.id]?.participates ?? true, percentText: rowStates[p.id]?.percentText ?? '',
  }));
  const values = rows.map((r) => rowValue(basis, r));
  const partialOk = values.every((v) => v !== null) && checkSplit(basis, values as number[]).ok;
  const splitOk = scope === 'common' || (scope === 'personal' && personal !== null) || (scope === 'partial' && partialOk);

  const valid = amountMinor !== null && countOk && firstOk && dateOk && splitOk;
  const preview = amountMinor !== null && installments
    ? installmentAmounts({ kind, minor: amountMinor }, count)
    : null;

  function submit() {
    if (!valid || amountMinor === null || date === null || scope === null) return;
    const split: Input<'createPurchase'>['split'] = scope === 'common' ? { scope }
      : scope === 'personal' ? { scope, memberId: personal! }
      : { scope, basis, parts: rows.map((r, i) => ({ memberId: r.id, value: values[i]! })) };
    save.mutate({
      id,
      purchasedOn: date,
      methodId: method.id,
      ...(card && { cardId: card.id }),
      categoryId: category.id,
      ...(concept.trim() && { concept: concept.trim() }),
      ...(method.payerId === null && { paidById: paidById ?? me!.id }),
      amount: { kind: installments ? kind : 'total', minor: amountMinor },
      ...(installments && { installments: { count, first: first! } }),
      split,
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
      <Chips<DateChoice> label={es.expenses.date} options={DATES} value={dateChoice} onChange={setDateChoice} />
      {dateChoice === 'other' && <Field label={es.expenses.dateText} value={dateText} onChangeText={setDateText} error={dateError} />}
      {dateOk && date < info.period.startsOn && <Help>{es.expenses.pastPeriod}</Help>}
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
          {preview && (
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
      <Chips<Scope> label={es.expenses.split} options={SCOPES} value={scope} onChange={setUserScope} />
      {scope === null && <Help>{es.expenses.chooseSplit}</Help>}
      {scope === 'common' && <Help>{es.expenses.commonDetail}</Help>}
      {scope === 'personal' && (
        <Chips label={es.expenses.forWhom} options={persons.map((p) => ({ value: p.id, label: p.name }))} value={personal} onChange={setPersonalId} />
      )}
      {scope === 'partial' && (
        <SplitEditor
          basis={basis} rows={rows} onBasisChange={setBasis}
          onRowChange={(rowId, change) => setRowStates((s) => ({ ...s, [rowId]: { ...s[rowId], ...change } }))}
        />
      )}
      <ErrorText>{errorText(save.error)}</ErrorText>
      <Button label={es.expenses.save} disabled={!valid || save.isPending} onPress={submit} />
      <LinkButton label={es.expenses.cancel} onPress={onDone} />
    </>
  );
}
