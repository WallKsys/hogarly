import { useQuery } from '@tanstack/react-query';
import { Fragment, useState } from 'react';
import { useSession } from '@/features/auth/SessionProvider';
import { useRoster } from '@/features/balances/useRoster';
import { cyclesKey, expensesKey, fetchCycles, fetchExpenses, fetchHouseholdInfo, householdInfoKey, type Expense } from '@/features/expenses/api';
import { localToday } from '@/features/expenses/DateChoice';
import { ExpenseRow } from '@/features/expenses/ExpenseRow';
import { groupByDay } from '@/features/expenses/groupByDay';
import { categoriesKey, fetchCategories } from '@/features/household/categories';
import { es } from '@/i18n/es';
import { formatDate } from '@/i18n/format';
import { Empty, SectionTitle } from '@/ui/controls';
import { applyOrder, Paginator, SortToggle, usePagination, type SortOrder } from '@/ui/Paginator';
import { PeriodSwitcher } from '@/ui/PeriodSwitcher';
import { QueryStatus } from '@/ui/QueryStatus';

const PAGE_SIZE = 15;

/** Movimientos de un período, lo más nuevo primero. Arranca en el período de hoy. */
export function ExpenseList() {
  const { userId } = useSession();
  const { members, people } = useRoster();
  const info = useQuery({ queryKey: householdInfoKey(userId), queryFn: fetchHouseholdInfo });
  const cycles = useQuery({ queryKey: cyclesKey(userId), queryFn: fetchCycles });
  const [picked, setPicked] = useState<string | null>(null);
  const [order, setOrder] = useState<SortOrder>('desc');
  // Solo para el ícono: sin ellas la fila se ve igual, con la inicial.
  const categories = useQuery({ queryKey: categoriesKey(userId), queryFn: fetchCategories });
  const list = cycles.data ?? [];
  const current = list.find((c) => info.data && c.startsOn <= info.data.today && info.data.today <= c.endsOn) ?? list.at(-1);
  const cycle = list.find((c) => c.id === picked) ?? current;
  const expenses = useQuery({
    queryKey: expensesKey(userId, cycle?.id ?? null),
    queryFn: () => fetchExpenses(cycle!.id),
    enabled: cycle !== undefined,
  });
  const ordered = applyOrder(expenses.data ?? [], order);
  const paged = usePagination(ordered, PAGE_SIZE, `${cycle?.id ?? ''}:${order}`);

  if (!info.data || !cycles.data) return <QueryStatus query={info.data ? cycles : info} />;
  if (!cycle) return <Empty>{es.expenses.empty}</Empty>;
  const index = list.indexOf(cycle);
  const categoryOf = (e: Expense) => categories.data?.find((c) => c.id === e.categoryId) ?? { name: e.categoryName };
  // Hasta leer los miembros la fila no dice quién, para no llamar "ex miembro" a quien sigue.
  const payerOf = (e: Expense) => (members.data ? people.find((m) => m.id === e.paidById)?.name ?? es.balances.exMember : null);
  const row = (e: Expense) => {
    const detail = [
      // Sin concepto el nombre ya es la categoría.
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
      <PeriodSwitcher
        label={`${formatDate(cycle.startsOn)} – ${formatDate(cycle.endsOn)}`}
        {...(index > 0 && { onPrevious: () => setPicked(list[index - 1]!.id) })}
        {...(index < list.length - 1 && { onNext: () => setPicked(list[index + 1]!.id) })}
      />
      {!expenses.data ? <QueryStatus query={expenses} />
        : expenses.data.length === 0 ? <Empty>{es.expenses.empty}</Empty>
        : (
          <>
            {expenses.data.length > 1 ? <SortToggle order={order} onChange={setOrder} /> : null}
            {groupByDay(paged.visible, localToday(info.data, new Date())).map((day) => (
              <Fragment key={day.title}>
                <SectionTitle>{day.title}</SectionTitle>
                {day.items.map(row)}
              </Fragment>
            ))}
            <Paginator
              page={paged.page}
              totalPages={paged.totalPages}
              totalItems={paged.totalItems}
              showAll={paged.showAll}
              onPage={paged.setPage}
              onToggleShowAll={paged.toggleShowAll}
            />
          </>
        )}
    </>
  );
}
