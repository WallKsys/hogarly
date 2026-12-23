import { useEffect, useState } from 'react';
import { currencyExponent } from '@/domain/currencies';
import type { LocalDate } from '@/domain/dateRule';
import type { Input } from '@/contract';
import type { Scope } from '@/domain/expenseSplit';
import { amountFits, formatAmount, parseAmount } from '@/domain/purchase';
import { checkSplit, type SplitBasis } from '@/domain/split';
import { fetchHouseholdInfo, householdInfoKey, updatePurchase, type Expense, type HouseholdInfo } from '@/features/expenses/api';
import { DateFields, useDateChoice } from '@/features/expenses/DateChoice';
import { OptionalConcept } from '@/features/expenses/OptionalConcept';
import { scopeChoices, type EditScope } from '@/features/expenses/scopes';
import { SplitSheetRow } from '@/features/expenses/SplitChoice';
import { categoriesKey, fetchCategories } from '@/features/household/categories';
import { CurrencyAmountField } from '@/features/household/CurrencyAmountField';
import { useCategoryUsage } from '@/features/household/categoryUsage';
import type { Household } from '@/features/members/api';
import { useMembers } from '@/features/members/useMembers';
import { useSession } from '@/features/auth/SessionProvider';
import { es } from '@/i18n/es';
import { ApiError, errorText } from '@/lib/api';
import { CategoryGrid } from '@/features/household/CategoryGrid';
import { Button, Chips, ErrorText, Help, LinkButton } from '@/ui/controls';
import { rowValue, type SplitRow } from '@/ui/SplitEditor';
import { useOpenedVersion } from '@/ui/useOpenedVersion';
import { useSave } from '@/ui/useSave';
import { useQuery } from '@tanstack/react-query';

type RowState = Partial<Pick<SplitRow, 'participates' | 'percentText'>>;
const KINDS = [
  { value: 'total', label: es.expenses.total },
  { value: 'perInstallment', label: es.expenses.perInstallment },
] as const;
const scopeLabel: Record<EditScope, string> = { this: es.expenses.scopeThis, following: es.expenses.scopeFollowing, all: es.expenses.scopeAll };

/** La fecha de la compra entera: se monta cuando llega el "hoy" del hogar y avisa cada fecha que queda elegida. */
function EditDate({ info, initial, onChange }: { info: HouseholdInfo; initial: LocalDate; onChange: (date: LocalDate | null) => void }) {
  const state = useDateChoice(info, new Date(), initial);
  useEffect(() => { onChange(state.ok ? state.date : null); }, [state.date, state.ok, onChange]);
  return <DateFields state={state} />;
}

/**
 * Cambia concepto, categoría, fecha, monto o reparto de las cuotas que alcanza el alcance elegido. Manda solo
 * lo que cambió. Lo escrito no se pisa si alguien más lo cambia mientras tanto: avisa. Salvo el monto cuando
 * cambian la moneda: ese número era de la anterior.
 */
export function EditPurchase({ expenses, selected, hasRefunds, household, onClose }: {
  expenses: Expense[];
  selected: Expense;
  hasRefunds: boolean;
  household: Household;
  onClose: () => void;
}) {
  const { userId } = useSession();
  const categories = useQuery({ queryKey: categoriesKey(userId), queryFn: fetchCategories });
  const opened = useOpenedVersion(selected.version);
  const info = useQuery({ queryKey: householdInfoKey(userId), queryFn: fetchHouseholdInfo });
  // `null`: la fecha elegida no vale (futura).
  const [date, setDate] = useState<LocalDate | null>(selected.purchasedOn);
  const { me } = useMembers();
  const { usage } = useCategoryUsage(me?.id, categories.data);
  const choices = scopeChoices(selected.installmentNumber, selected.installmentCount);
  const [scope, setScope] = useState<EditScope>(choices[0]!);
  // Un reintegro se guarda negativo, pero se escribe (y se manda) en positivo.
  const initialAmount = formatAmount(Math.abs(selected.amountMinor), currencyExponent(selected.currencyCode) ?? 2);
  const [concept, setConcept] = useState(selected.concept ?? '');
  const [categoryId, setCategoryId] = useState(selected.categoryId);
  const [amountText, setAmountText] = useState(initialAmount);
  const [currency, setCurrency] = useState(selected.currencyCode);
  const [savedCurrency, setSavedCurrency] = useState(selected.currencyCode);
  if (savedCurrency !== selected.currencyCode) {
    setSavedCurrency(selected.currencyCode);
    setCurrency(selected.currencyCode);
    setAmountText(initialAmount);
  }
  const [confirming, setConfirming] = useState(false);
  const [kind, setKind] = useState<'total' | 'perInstallment'>('perInstallment');
  // `null`: no se tocó, y el reparto queda como estaba.
  const [splitScope, setSplitScope] = useState<Scope | null>(null);
  const [personalId, setPersonalId] = useState<string | null>(null);
  const [basis, setBasis] = useState<SplitBasis>('equal');
  const [rowStates, setRowStates] = useState<Record<string, RowState>>({});
  const save = useSave(
    async (input: Input<'updatePurchase'>) => opened.saved((await updatePurchase(input)).version),
    onClose,
  );

  const persons = household.members.filter((m) => m.kind === 'person');
  // Un reintegro vinculado copia categoría y reparto de su compra.
  const copied = selected.refundOfId !== null;
  const reachedBy = (next: EditScope) => next === 'this' ? 1
    : next === 'following' ? expenses.filter((e) => e.installmentNumber >= selected.installmentNumber).length : expenses.length;
  const reached = reachedBy(scope);
  const otherCurrency = currency !== selected.currencyCode;
  // Por qué la moneda no se puede cambiar; un reintegro vinculado, además, usa la de su compra.
  const locked = copied ? undefined
    : hasRefunds ? es.errors.reasons.currency_has_refunds
    : reached < expenses.length ? es.errors.reasons.currency_whole_purchase : undefined;
  // En otra moneda se manda siempre el monto, aunque el número coincida.
  const amountChanged = otherCurrency || amountText !== initialAmount;
  const amountMinor = parseAmount(amountText, currencyExponent(currency) ?? 2);
  // Compartido: otro puede haber saldado ya su parte en la moneda anterior.
  const shared = expenses.some((e) => e.shares.some((s) => s.memberId !== e.paidById && s.amountMinor !== 0));
  const rows: SplitRow[] = persons.map((p) => ({
    id: p.id, label: p.name, participates: rowStates[p.id]?.participates ?? true, percentText: rowStates[p.id]?.percentText ?? '',
  }));
  const values = rows.map((r) => rowValue(basis, r));
  const splitOk = splitScope === 'common' || (splitScope === 'personal' && personalId !== null)
    || (splitScope === 'partial' && values.every((v) => v !== null) && checkSplit(basis, values as number[]).ok);

  const changes: Input<'updatePurchase'>['changes'] = {
    ...((selected.concept ?? '') !== concept.trim() && { concept: concept.trim() || null }),
    ...(!copied && categoryId !== selected.categoryId && { categoryId }),
    ...(otherCurrency && { currencyCode: currency }),
    // Solo en todas las cuotas a la vez.
    ...(scope === 'all' && date !== null && date !== selected.purchasedOn && { purchasedOn: date }),
    ...(amountChanged && amountMinor !== null && { amount: { kind: reached > 1 ? kind : 'total', minor: amountMinor } }),
    ...(splitScope !== null && splitOk && {
      split: splitScope === 'common' ? { scope: splitScope }
        : splitScope === 'personal' ? { scope: splitScope, memberId: personalId! }
        : { scope: splitScope, basis, parts: rows.map((r, i) => ({ memberId: r.id, value: values[i]! })) },
    }),
  };
  const fits = !amountChanged || amountMinor === null || amountFits({ kind: reached > 1 ? kind : 'total', minor: amountMinor }, reached);
  const valid = (scope !== 'all' || date !== null) && Object.keys(changes).length > 0 && (!amountChanged || amountMinor !== null) && fits && (splitScope === null || splitOk)
    && !(otherCurrency && locked !== undefined);
  const stale = save.error instanceof ApiError && save.error.key === 'stale';

  function changeCurrency(code: string) {
    if (code === currency) return;
    setAmountText(code === selected.currencyCode ? initialAmount : '');
    setCurrency(code);
    setConfirming(false);
  }
  function changeScope(next: EditScope) {
    // Solo en todas las cuotas a la vez: al achicar el alcance se deshace.
    if (reachedBy(next) < expenses.length) changeCurrency(selected.currencyCode);
    setScope(next);
  }
  const submit = () => save.mutate({
    purchaseId: selected.purchaseId, version: selected.version, scope, installmentNumber: selected.installmentNumber, changes,
  });

  return (
    <>
      {(opened.changed || stale) && <Help>{es.expenses.changedWhileEditing}</Help>}
      {choices.length > 1 && (
        <Chips label={es.expenses.scope} options={choices.map((value) => ({ value, label: scopeLabel[value] }))} value={scope} onChange={changeScope} />
      )}
      <CurrencyAmountField
        big label={es.expenses.amount} value={amountText} onChangeText={setAmountText} currency={currency}
        // Aunque se trabe (llegó un reintegro), con otra elegida hay que poder volver.
        {...(!copied && (locked === undefined || otherCurrency) && { onCurrency: changeCurrency })}
        {...(locked !== undefined && { locked })}
        error={amountText !== '' && amountMinor === null ? es.expenses.amountInvalid : undefined}
      />
      {scope === 'all' && info.data && <EditDate info={info.data} initial={selected.purchasedOn} onChange={setDate} />}
      <OptionalConcept value={concept} onChange={setConcept} />
      {categories.data && usage && !copied && (
        <CategoryGrid categories={categories.data} usage={usage} value={categoryId} onChange={setCategoryId} />
      )}
      {!fits && <ErrorText>{es.errors.reasons.amount_too_small}</ErrorText>}
      {reached > 1 && amountChanged && <Chips label={es.expenses.amountIs} options={KINDS} value={kind} onChange={setKind} />}
      {!copied && (
        <SplitSheetRow
          ok={splitOk} unchanged={splitScope === null}
          props={{
            scope: splitScope, onScope: setSplitScope, persons, personalId, onPersonal: setPersonalId, basis, onBasis: setBasis, rows,
            onRow: (rowId, change) => setRowStates((state) => ({ ...state, [rowId]: { ...state[rowId], ...change } })),
          }}
        />
      )}
      <ErrorText>{stale ? undefined : errorText(save.error)}</ErrorText>
      {confirming && otherCurrency ? (
        <>
          <Help>{es.currency.crossed(selected.currencyCode, currency)}</Help>
          <Button label={es.currency.confirm} disabled={!valid || save.isPending} onPress={submit} />
          <LinkButton label={es.expenses.cancel} onPress={() => setConfirming(false)} />
        </>
      ) : (
        <>
          <Button
            label={copied || selected.isRefund ? es.expenses.saveRefund : es.expenses.saveExpense} disabled={!valid || save.isPending}
            onPress={() => (otherCurrency && shared ? setConfirming(true) : submit())}
          />
          <LinkButton label={es.expenses.cancel} onPress={onClose} />
        </>
      )}
    </>
  );
}
