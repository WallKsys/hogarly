import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { useSession } from '@/features/auth/SessionProvider';
import { cyclesKey, expensesKey, fetchCycles, fetchExpenses, fetchHouseholdInfo, householdInfoKey } from '@/features/expenses/api';
import { es } from '@/i18n/es';
import { formatDate, formatMoney } from '@/i18n/format';
import { Help, Label, LinkButton, Row } from '@/ui/controls';
import { QueryStatus } from '@/ui/QueryStatus';

/** Movimientos de un período, lo más nuevo primero. Arranca en el período de hoy. */
export function ExpenseList() {
  const router = useRouter();
  const { userId } = useSession();
  const info = useQuery({ queryKey: householdInfoKey(userId), queryFn: fetchHouseholdInfo });
  const cycles = useQuery({ queryKey: cyclesKey(userId), queryFn: fetchCycles });
  const [picked, setPicked] = useState<string | null>(null);
  const list = cycles.data ?? [];
  const current = list.find((c) => info.data && c.startsOn <= info.data.today && info.data.today <= c.endsOn) ?? list.at(-1);
  const cycle = list.find((c) => c.id === picked) ?? current;
  const expenses = useQuery({
    queryKey: expensesKey(userId, cycle?.id ?? null),
    queryFn: () => fetchExpenses(cycle!.id),
    enabled: cycle !== undefined,
  });

  if (!info.data || !cycles.data) return <QueryStatus query={info.data ? cycles : info} />;
  if (!cycle) return <Help>{es.expenses.empty}</Help>;
  const index = list.indexOf(cycle);
  const { currencyCode, exponent } = info.data;
  return (
    <>
      <Label>{`${formatDate(cycle.startsOn)} – ${formatDate(cycle.endsOn)}`}</Label>
      <LinkButton label={es.expenses.previousPeriod} disabled={index <= 0} onPress={() => setPicked(list[index - 1]!.id)} />
      <LinkButton label={es.expenses.nextPeriod} disabled={index >= list.length - 1} onPress={() => setPicked(list[index + 1]!.id)} />
      {!expenses.data ? <QueryStatus query={expenses} />
        : expenses.data.length === 0 ? <Help>{es.expenses.empty}</Help>
        : expenses.data.map((e) => {
          const detail = [
            formatMoney(e.amountMinor, currencyCode, exponent), formatDate(e.purchasedOn),
            e.installmentCount > 1 ? `${e.installmentNumber}/${e.installmentCount}` : null,
            e.isRefund ? es.expenses.refund : null,
            e.visibility === 'private' ? es.expenses.private : null,
          ].filter(Boolean).join(' · ');
          return <Row key={e.id} label={e.concept ?? e.categoryName} detail={detail} onPress={() => router.push(`/gasto/${e.purchaseId}`)} />;
        })}
    </>
  );
}

