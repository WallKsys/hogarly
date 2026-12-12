import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { useSession } from '@/features/auth/SessionProvider';
import { cyclesKey, expensesKey, fetchCycles, fetchExpenses, fetchHouseholdInfo, householdInfoKey, type Expense } from '@/features/expenses/api';
import { localToday } from '@/features/expenses/DateChoice';
import { groupByDay } from '@/features/expenses/groupByDay';
import { categoriesKey, fetchCategories } from '@/features/household/categories';
import { es } from '@/i18n/es';
import { formatDate, formatMoney } from '@/i18n/format';
import { CategoryMark } from '@/ui/CategoryMark';
import { Circle, Empty, Group, Row } from '@/ui/controls';
import { PeriodSwitcher } from '@/ui/PeriodSwitcher';
import { QueryStatus } from '@/ui/QueryStatus';
import { useTheme } from '@/ui/theme';

/** Movimientos de un período, lo más nuevo primero. Arranca en el período de hoy. */
export function ExpenseList() {
  const router = useRouter();
  const { userId } = useSession();
  const info = useQuery({ queryKey: householdInfoKey(userId), queryFn: fetchHouseholdInfo });
  const cycles = useQuery({ queryKey: cyclesKey(userId), queryFn: fetchCycles });
  const [picked, setPicked] = useState<string | null>(null);
  // Solo para el ícono: sin ellas la fila se ve igual, con la inicial.
  const categories = useQuery({ queryKey: categoriesKey(userId), queryFn: fetchCategories });
  const { colors } = useTheme();
  const list = cycles.data ?? [];
  const current = list.find((c) => info.data && c.startsOn <= info.data.today && info.data.today <= c.endsOn) ?? list.at(-1);
  const cycle = list.find((c) => c.id === picked) ?? current;
  const expenses = useQuery({
    queryKey: expensesKey(userId, cycle?.id ?? null),
    queryFn: () => fetchExpenses(cycle!.id),
    enabled: cycle !== undefined,
  });

  if (!info.data || !cycles.data) return <QueryStatus query={info.data ? cycles : info} />;
  if (!cycle) return <Empty>{es.expenses.empty}</Empty>;
  const index = list.indexOf(cycle);
  const { currencyCode, exponent } = info.data;
  const categoryOf = (e: Expense) => categories.data?.find((c) => c.id === e.categoryId) ?? { name: e.categoryName };
  const row = (e: Expense) => {
    const detail = [
      e.installmentCount > 1 ? `${e.installmentNumber}/${e.installmentCount}` : null,
      e.isRefund ? es.expenses.refund : null,
      e.visibility === 'private' ? es.expenses.private : null,
    ].filter(Boolean).join(' · ');
    return (
      <Row
        key={e.id} label={e.concept ?? e.categoryName} detail={detail} amount={formatMoney(e.amountMinor, currencyCode, exponent)}
        leading={<Circle><CategoryMark category={categoryOf(e)} color={colors.accent} /></Circle>}
        onPress={() => router.push(`/gasto/${e.purchaseId}`)}
      />
    );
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
        : groupByDay(expenses.data, localToday(info.data, new Date())).map((day) => <Group key={day.title} title={day.title}>{day.items.map(row)}</Group>)}
    </>
  );
}
