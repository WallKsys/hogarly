import DateTimePicker from '@react-native-community/datetimepicker';
import { useQuery } from '@tanstack/react-query';
import { Fragment, useState } from 'react';
import type { LocalDate } from '@/domain/dateRule';
import { useSession } from '@/features/auth/SessionProvider';
import { useRoster } from '@/features/balances/useRoster';
import {
  fetchHouseholdInfo, hasSearchFilter, householdInfoKey, SEARCH_LIMIT, searchExpenses, searchExpensesKey,
  type Expense, type SearchFilters,
} from '@/features/expenses/api';
import { localToday } from '@/features/expenses/DateChoice';
import { ExpenseRow } from '@/features/expenses/ExpenseRow';
import { groupByDay } from '@/features/expenses/groupByDay';
import { presetRange, startOfMonth, type DatePreset } from '@/features/expenses/searchDates';
import { categoriesKey, fetchCategories } from '@/features/household/categories';
import { fetchMethods, methodsKey } from '@/features/payment-methods/api';
import { es } from '@/i18n/es';
import { formatDate } from '@/i18n/format';
import { fromDate, toDate } from '@/ui/calendarDate';
import { ChoiceList, Empty, Field, Group, Help, LinkButton, Row, SectionTitle } from '@/ui/controls';
import { QueryStatus } from '@/ui/QueryStatus';
import { SheetRow } from '@/ui/Sheet';

const DATE_OPTIONS = [
  { value: 'all', label: es.search.allDates },
  { value: 'thisMonth', label: es.search.thisMonth },
  { value: 'lastMonth', label: es.search.lastMonth },
  { value: 'last3Months', label: es.search.last3Months },
  { value: 'custom', label: es.search.customDates },
] as const;

const ALL = '__all__';

/** Búsqueda de gastos por nombre/categoría, categoría puntual, fechas y medio de pago. */
export function SearchExpenses() {
  const { userId } = useSession();
  const { members, people } = useRoster();
  const info = useQuery({ queryKey: householdInfoKey(userId), queryFn: fetchHouseholdInfo });
  const categories = useQuery({ queryKey: categoriesKey(userId), queryFn: fetchCategories });
  const methods = useQuery({ queryKey: methodsKey(userId), queryFn: fetchMethods });

  const [text, setText] = useState('');
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [methodId, setMethodId] = useState<string | null>(null);
  const [datePreset, setDatePreset] = useState<DatePreset>('all');
  const [customFrom, setCustomFrom] = useState<LocalDate | null>(null);
  const [customTo, setCustomTo] = useState<LocalDate | null>(null);
  const [picking, setPicking] = useState<'from' | 'to' | null>(null);

  const today = info.data ? localToday(info.data, new Date()) : null;
  const range = datePreset === 'custom'
    ? { from: customFrom, to: customTo }
    : today !== null ? presetRange(datePreset, today) : { from: null, to: null };

  const filters: SearchFilters = { text, categoryId, methodId, from: range.from, to: range.to };
  const active = hasSearchFilter(filters);

  const results = useQuery({
    queryKey: searchExpensesKey(userId, filters),
    queryFn: () => searchExpenses(filters),
    enabled: active,
  });

  if (!info.data) return <QueryStatus query={info} />;

  const categoryList = categories.data ?? [];
  const methodList = methods.data ?? [];
  const selectedCategory = categoryList.find((c) => c.id === categoryId)?.name ?? es.search.allCategories;
  const selectedMethod = methodList.find((m) => m.id === methodId)?.name ?? es.search.allMethods;
  const dateLabel = datePreset === 'all' ? es.search.allDates
    : datePreset === 'thisMonth' ? es.search.thisMonth
    : datePreset === 'lastMonth' ? es.search.lastMonth
    : datePreset === 'last3Months' ? es.search.last3Months
    : customFrom && customTo ? `${formatDate(customFrom)} – ${formatDate(customTo)}`
    : es.search.customDates;

  function choosePreset(preset: DatePreset) {
    setDatePreset(preset);
    if (preset === 'custom' && today !== null) {
      setCustomFrom((prev) => prev ?? startOfMonth(today));
      setCustomTo((prev) => prev ?? today);
    }
  }

  function clearAll() {
    setText('');
    setCategoryId(null);
    setMethodId(null);
    setDatePreset('all');
    setCustomFrom(null);
    setCustomTo(null);
    setPicking(null);
  }

  const categoryOf = (e: Expense) => categoryList.find((c) => c.id === e.categoryId) ?? { name: e.categoryName };
  const payerOf = (e: Expense) => (members.data ? people.find((m) => m.id === e.paidById)?.name ?? es.balances.exMember : null);
  const renderRow = (e: Expense) => {
    const detail = [
      e.concept === null ? null : e.categoryName,
      payerOf(e),
      es.expenses[e.scope],
      e.isRefund ? es.expenses.refund : null,
      e.visibility === 'private' ? es.expenses.private : null,
    ].filter(Boolean).join(' · ');
    return <ExpenseRow key={e.id} expense={e} category={categoryOf(e)} detail={detail} />;
  };

  return (
    <>
      <Field label={es.search.query} value={text} onChangeText={setText} maxLength={60} autoFocus />
      <Group>
        <SheetRow label={es.expenses.category} value={selectedCategory}>
          {(close) => (
            <ChoiceList<string>
              label={es.expenses.category}
              options={[{ value: ALL, label: es.search.allCategories }, ...categoryList.map((c) => ({ value: c.id, label: c.name }))]}
              value={categoryId ?? ALL}
              onChange={(v) => { setCategoryId(v === ALL ? null : v); close(); }}
            />
          )}
        </SheetRow>
        <SheetRow label={es.expenses.method} value={selectedMethod}>
          {(close) => (
            <ChoiceList<string>
              label={es.expenses.method}
              options={[{ value: ALL, label: es.search.allMethods }, ...methodList.map((m) => ({ value: m.id, label: m.name }))]}
              value={methodId ?? ALL}
              onChange={(v) => { setMethodId(v === ALL ? null : v); close(); }}
            />
          )}
        </SheetRow>
        <SheetRow label={es.search.dates} value={dateLabel}>
          {(close) => (
            <ChoiceList<DatePreset>
              label={es.search.dates}
              options={DATE_OPTIONS}
              value={datePreset}
              onChange={(preset) => { choosePreset(preset); close(); }}
            />
          )}
        </SheetRow>
      </Group>
      {datePreset === 'custom' && customFrom !== null && customTo !== null && (
        <Group>
          <Row label={es.search.from} detail={formatDate(customFrom)} onPress={() => setPicking('from')} />
          <Row label={es.search.to} detail={formatDate(customTo)} onPress={() => setPicking('to')} />
        </Group>
      )}
      {picking !== null && today !== null && (
        <DateTimePicker
          mode="date"
          value={toDate(picking === 'from' ? (customFrom ?? today) : (customTo ?? today))}
          maximumDate={toDate(today)}
          onValueChange={(_, day) => {
            const picked = fromDate(day);
            setPicking(null);
            if (picking === 'from') {
              setCustomFrom(picked);
              if (customTo !== null && picked > customTo) setCustomTo(picked);
            } else {
              setCustomTo(picked);
              if (customFrom !== null && picked < customFrom) setCustomFrom(picked);
            }
          }}
          onDismiss={() => setPicking(null)}
        />
      )}
      {active && <LinkButton label={es.search.clear} onPress={clearAll} />}
      {!active ? <Empty>{es.search.hint}</Empty>
        : !results.data ? <QueryStatus query={results} />
        : results.data.length === 0 ? <Empty>{es.search.empty}</Empty>
        : (
          <>
            <Help>{results.data.length === SEARCH_LIMIT ? es.search.more(SEARCH_LIMIT) : es.search.count(results.data.length)}</Help>
            {groupByDay(results.data, today!).map((day) => (
              <Fragment key={day.title}>
                <SectionTitle>{day.title}</SectionTitle>
                {day.items.map(renderRow)}
              </Fragment>
            ))}
          </>
        )}
    </>
  );
}
