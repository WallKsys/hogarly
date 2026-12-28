import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useEffect } from 'react';
import { byCurrency } from '@/domain/currencies';
import { budgetSummary } from '@/domain/budget';
import { paymentActions } from '@/domain/payments';
import { canManage } from '@/domain/permissions';
import { useBalances } from '@/features/balances/useBalances';
import { useRoster } from '@/features/balances/useRoster';
import { useSession } from '@/features/auth/SessionProvider';
import { cyclesKey, expensesKey, fetchCycles, fetchExpenses, type Expense } from '@/features/expenses/api';
import { localToday } from '@/features/expenses/DateChoice';
import { expenseDetail, payerNote } from '@/features/expenses/expenseLine';
import { ExpenseRow } from '@/features/expenses/ExpenseRow';
import { budgetKey, dueStatementsKey, fetchBudget, fetchDueStatements, fetchUpcoming, upcomingKey } from '@/features/home/api';
import { BudgetHero } from '@/features/home/BudgetHero';
import { categoriesKey, fetchCategories } from '@/features/household/categories';
import { fetchSettlement, settlementKey } from '@/features/household/settlement';
import { OutboxBanner } from '@/features/outbox/OutboxBanner';
import { fetchMethods, methodsKey } from '@/features/payment-methods/api';
import { PaymentCard } from '@/features/payments/PaymentCard';
import { usePayments } from '@/features/payments/usePayments';
import { fetchOccurrences, fetchRecurring, occurrencesKey, recurringKey } from '@/features/recurring/api';
import { useSyncRecurring } from '@/features/recurring/useSyncRecurring';
import { es } from '@/i18n/es';
import { formatDayMonth, formatMoney, formatShortMoney } from '@/i18n/format';
import { isOffline } from '@/lib/api';
import { Columns } from '@/ui/Columns';
import { Empty, Initial, LinkButton, Row, Screen, SectionTitle } from '@/ui/controls';
import { Hero, HeroAction } from '@/ui/Hero';
import { QueryStatus } from '@/ui/QueryStatus';
import { useRefresh } from '@/features/recurring/useRefresh';
import { ScreenHelp } from '@/features/help/ScreenHelp';

/** El resumen del período: el tope, lo que espera algo mío, el saldo, lo que viene y lo último. */
export function Home() {
  const router = useRouter();
  const { userId } = useSession();
  const { me, members, people } = useRoster();
  const { pairs, info } = useBalances(null);
  useSyncRecurring();
  const refresh = useRefresh();

  const today = info.data ? localToday(info.data, new Date()) : null;
  const cycles = useQuery({ queryKey: cyclesKey(userId), queryFn: fetchCycles });
  const list = cycles.data ?? [];
  // El período es el último que dio api, no el del reloj: sin señal es el que quedó leído, con sus gastos.
  const startsOn = info.data?.period.startsOn;
  const cycle = list.findLast((c) => startsOn !== undefined && c.startsOn <= startsOn);
  // La lista se lee directo de la base y puede llegar antes de que api cree el período nuevo.
  const stale = startsOn !== undefined && cycles.data !== undefined && !cycles.data.some((c) => c.startsOn === startsOn);
  const client = useQueryClient();
  useEffect(() => {
    if (stale) void client.invalidateQueries({ queryKey: cyclesKey(userId) });
  }, [stale, startsOn, client, userId]);
  const next = cycle ? list.filter((c) => c.seq > cycle.seq).slice(0, 3) : [];
  const nextIds = next.map((c) => c.id);

  const expenses = useQuery({ queryKey: expensesKey(userId, cycle?.id ?? null), queryFn: () => fetchExpenses(cycle!.id), enabled: cycle !== undefined });
  const occurrences = useQuery({ queryKey: occurrencesKey(userId, cycle?.id ?? null), queryFn: () => fetchOccurrences(cycle!.id), enabled: cycle !== undefined });
  const recurring = useQuery({ queryKey: recurringKey(userId), queryFn: fetchRecurring });
  const budget = useQuery({ queryKey: budgetKey(userId), queryFn: fetchBudget });
  const upcoming = useQuery({ queryKey: upcomingKey(userId, nextIds), queryFn: () => fetchUpcoming(nextIds), enabled: nextIds.length > 0 });
  const due = useQuery({ queryKey: dueStatementsKey(userId, today ?? ''), queryFn: () => fetchDueStatements(today!), enabled: today !== null });
  const methods = useQuery({ queryKey: methodsKey(userId), queryFn: fetchMethods });
  const settlement = useQuery({ queryKey: settlementKey(userId), queryFn: fetchSettlement });
  const categories = useQuery({ queryKey: categoriesKey(userId), queryFn: fetchCategories });
  const payments = usePayments();

  // Sin período todavía (un hogar recién creado) no hay gastos ni fijos que leer.
  const noCycle = cycles.data !== undefined && !cycle;
  const spent = noCycle ? [] : expenses.data;
  const expected = noCycle ? [] : occurrences.data;
  const ready = info.data && cycles.data && spent && expected && recurring.data && budget.data !== undefined;
  const missing = [info, cycles, expenses, occurrences, recurring, budget].filter((q) => q.data === undefined && !(noCycle && (q === expenses || q === occurrences)));

  // Lo demás no traba el bloque, pero si no se pudo leer no puede parecer que no hay nada.
  const failed = [members, pairs, payments, due, methods, settlement, upcoming].filter((q) => q.data === undefined && q.isError);
  const waiting = [...(ready ? [] : missing), ...failed];

  const periodEnd = cycle?.endsOn ?? info.data?.period.endsOn;
  const title = info.data?.name ?? es.appName;
  const actions = (
    <>
      <ScreenHelp id="inicio" onHero />
      <HeroAction icon="cog-outline" label={es.settings.title} onPress={() => router.push('/configuracion')} />
    </>
  );
  const summary = ready ? budgetSummary({
    budget: budget.data!, homeCurrency: info.data!.currencyCode, spent: spent!,
    pending: expected!.filter((o) => o.status === 'pending').flatMap((o) => {
      const found = recurring.data!.find((r) => r.id === o.recurringId);
      return found ? [{ amountMinor: o.estimatedMinor, currencyCode: o.currencyCode, scope: found.scope }] : [];
    }),
  }) : null;

  const nameOf = (id: string) => people.find((p) => p.id === id)?.name ?? es.balances.exMember;
  const noteOf = (e: Expense) => {
    const note = payerNote(e, nameOf(e.paidById));
    return note === undefined ? {} : { note };
  };
  const toConfirm = me ? (payments.data ?? []).filter((p) => p.status === 'pending' && paymentActions(me.id, p, people).includes('confirm')) : [];
  const statements = (due.data ?? []).flatMap((s) => {
    const method = methods.data?.find((m) => m.id === s.methodId);
    // Sin cierre ya no lleva resúmenes: los que quedaron con compras no se confirman.
    return me && method && method.closing !== null && canManage(method.payerId, me, members.data!.members) ? [{ ...s, name: method.name }] : [];
  });
  const owed = settlement.data && info.data
    ? byCurrency((pairs.data ?? []).filter((p) => p.owedMinor !== 0), info.data.currencyCode).flatMap((g) => g.items)
    : [];
  const columns = info.data ? next.map((c) => {
    const totals = byCurrency((upcoming.data ?? []).filter((u) => u.cycleId === c.id), info.data.currencyCode)
      .map((g) => ({ code: g.currencyCode, total: g.items.reduce((sum, u) => sum + u.amountMinor, 0) }))
      .filter((t) => t.total !== 0);
    return { key: c.id, title: formatDayMonth(c.startsOn), lines: totals.map((t) => formatShortMoney(t.total, t.code)) };
  }) : [];
  const categoryOf = (e: Expense) => categories.data?.find((c) => c.id === e.categoryId) ?? { name: e.categoryName };
  const dayOf = (date: string) => {
    const days = (Date.parse(today!) - Date.parse(date)) / 86_400_000;
    return days === 0 ? es.expenses.today.toLowerCase() : days === 1 ? es.expenses.yesterday.toLowerCase() : formatDayMonth(date);
  };

  return (
    <Screen
      tab
      refresh={refresh}
      {...(summary && { tone: summary.tone })}
      hero={summary
        ? (
          <BudgetHero
            title={title} summary={summary} totalMinor={budget.data?.amountMinor ?? null} periodEnd={periodEnd!} ended={today! > periodEnd!} action={actions}
            onSetBudget={me?.role === 'admin' ? () => router.push('/configuracion/tope') : undefined}
          />
        )
        : <Hero title={title} action={actions} />}
    >
      <OutboxBanner />
      {waiting.length > 0 && <QueryStatus query={{
        isError: waiting.some((q) => q.isError), isFetching: waiting.some((q) => q.isFetching),
        // Si alguna falló por otra cosa que la señal, eso es lo que hay que decir.
        error: waiting.find((q) => q.isError && !isOffline(q.error))?.error ?? waiting.find((q) => q.isError)?.error ?? null,
        refetch: (() => Promise.all(waiting.map((q) => q.refetch()))) as never,
      }} />}
      {me && toConfirm.map((p) => <PaymentCard key={p.id} payment={p} meId={me.id} people={people} />)}
      {statements.map((s) => (
        <Row
          key={s.id} label={es.home.statement(s.name)} detail={es.home.closedOn(formatDayMonth(s.closesOn))}
          onPress={() => router.push(`/configuracion/medio/${s.methodId}/resumen/${s.id}`)}
        />
      ))}
      {me && owed.map((p) => {
        const other = nameOf(p.otherId);
        const amount = formatMoney(Math.abs(p.owedMinor), p.currencyCode);
        const mine = p.owedMinor > 0;
        return (
          <Row
            key={`${p.otherId}-${p.currencyCode}`} label={mine ? es.home.youOweTo(other) : es.home.theyOwe(other)}
            name={mine ? es.home.youOwe(other, amount) : es.home.owesYou(other, amount)}
            leading={<Initial name={other} />} amount={amount} positive={!mine}
            onPress={() => router.push({ pathname: '/saldos/[otherId]', params: { otherId: p.otherId, member: me.id } })}
          />
        );
      })}
      {columns.some((c) => c.lines.length > 0) && (
        <>
          <SectionTitle>{es.home.upcoming}</SectionTitle>
          <Columns items={columns.map((c) => (c.lines.length > 0 ? c : { ...c, lines: ['—'] }))} />
        </>
      )}
      {spent && today && members.data && (
        <>
          <SectionTitle>{es.home.latest}</SectionTitle>
          {spent.length === 0 ? <Empty>{es.expenses.empty}</Empty> : (
            <>
              {(spent as Expense[]).slice(0, 5).map((e) => (
                <ExpenseRow key={e.id} expense={e} category={categoryOf(e)} detail={`${dayOf(e.purchasedOn)} · ${expenseDetail(e)}`} {...noteOf(e)} />
              ))}
              <LinkButton label={es.home.seeAll} onPress={() => router.push('/gastos')} />
            </>
          )}
        </>
      )}
    </Screen>
  );
}
