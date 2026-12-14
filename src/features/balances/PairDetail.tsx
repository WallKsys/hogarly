import { useQuery } from '@tanstack/react-query';
import { byCurrency } from '@/domain/currencies';
import { showsRejected } from '@/domain/payments';
import { useSession } from '@/features/auth/SessionProvider';
import { detailKey, fetchDetail, fetchPurchaseCategories, type BalanceLine } from '@/features/balances/api';
import { CurrencySection } from '@/features/balances/CurrencySection';
import { fetchHouseholdInfo, householdInfoKey } from '@/features/expenses/api';
import { categoriesKey, fetchCategories } from '@/features/household/categories';
import { useRoster } from '@/features/balances/useRoster';
import type { Payment } from '@/features/payments/api';
import { usePayments } from '@/features/payments/usePayments';
import { es } from '@/i18n/es';
import { formatMoney } from '@/i18n/format';
import { isOffline } from '@/lib/api';
import { Help, Screen } from '@/ui/controls';
import { Hero } from '@/ui/Hero';
import { QueryStatus } from '@/ui/QueryStatus';
import { useRefresh } from '@/features/recurring/useRefresh';
import { Gone } from '@/ui/Gone';
import { ScreenHelp } from '@/features/help/ScreenHelp';

/** Lo que `memberId` y `otherId` se deben, renglón por renglón y sin mezclar monedas. Los pagos sin confirmar van aparte y no suman. */
export function PairDetail({ memberId, otherId }: { memberId: string; otherId: string }) {
  const { userId } = useSession();
  const { me, members, people, formerQuery: former } = useRoster();
  const info = useQuery({ queryKey: householdInfoKey(userId), queryFn: fetchHouseholdInfo });
  const lines = useQuery({ queryKey: detailKey(userId, memberId, otherId), queryFn: () => fetchDetail(memberId, otherId) });
  const payments = usePayments();
  const refresh = useRefresh();
  // Solo para el ícono de cada renglón: sin ellas se ve la inicial.
  const categories = useQuery({ queryKey: categoriesKey(userId), queryFn: fetchCategories });
  const purchaseIds = [...new Set((lines.data ?? []).flatMap((l) => (l.purchaseId === null ? [] : [l.purchaseId])))].sort();
  const bought = useQuery({ queryKey: ['balances', userId, 'categories', purchaseIds], queryFn: () => fetchPurchaseCategories(purchaseIds), enabled: lines.data !== undefined });
  const categoryOf = (l: BalanceLine) => categories.data?.find((c) => c.id === bought.data?.[l.purchaseId ?? '']);

  if (!members.data || !me || !info.data || !lines.data) {
    return (
      <Screen back title={es.balances.tab} action={<ScreenHelp id="saldo-detalle" />} refresh={refresh}>
        <QueryStatus query={[members, info, lines].find((q) => !q.data) ?? lines} />
      </Screen>
    );
  }
  // Un ex miembro sigue teniendo saldo; alguien que nunca estuvo, no.
  if (former.data !== undefined && !people.some((p) => p.id === otherId)) {
    return (
      <Screen back title={es.balances.tab} action={<ScreenHelp id="saldo-detalle" />}>
        <Gone>{es.members.unavailable}</Gone>
      </Screen>
    );
  }
  const nameOf = (id: string) => people.find((m) => m.id === id)?.name ?? es.balances.exMember;
  const home = info.data.currencyCode;
  const other = nameOf(otherId);
  const subject = nameOf(memberId);
  const pair = [memberId, otherId];
  const rejected = (payments.data ?? []).filter((p) => pair.includes(p.fromId) && pair.includes(p.toId) && showsRejected(me.id, p, people, new Date()));

  const summary = (of: BalanceLine[]) => {
    const total = of.filter((l) => !l.pending).reduce((sum, l) => sum + l.amountMinor, 0);
    const heading = total === 0 ? (memberId === me.id ? es.balances.detailTotalZero(other) : es.balances.settledThird(subject, other))
      : memberId === me.id ? (total > 0 ? es.balances.detailOwesTo(other) : es.balances.detailOwedBy(other))
      : (total > 0 ? es.balances.owesThird(subject, other) : es.balances.owesThird(other, subject));
    return { total, heading };
  };

  // Una moneda está si tiene movimientos o un rechazado que mostrar; sin nada, queda la del hogar.
  const entries: { currencyCode: string; line?: BalanceLine; rejected?: Payment }[] = [
    ...lines.data.map((line) => ({ currencyCode: line.currencyCode, line })),
    ...rejected.map((p) => ({ currencyCode: p.currencyCode, rejected: p })),
  ];
  const groups = byCurrency(entries, home);
  const sections = (groups.length > 0 ? groups : [{ currencyCode: home, items: [] as typeof entries }]).map((g) => {
    const of = g.items.flatMap((e) => (e.line ? [e.line] : []));
    return { currencyCode: g.currencyCode, lines: of, rejected: g.items.flatMap((e) => (e.rejected ? [e.rejected] : [])), ...summary(of) };
  });
  const several = sections.length > 1;
  const only = sections[0]!;

  // Mirando lo propio, el título es la persona y debajo del número va quién debe; a cargo de otro, la frase entera.
  const mine = memberId === me.id;
  const hero = several
    ? <Hero back action={<ScreenHelp id="saldo-detalle" onHero />} title={es.balances.pairTitle(mine ? null : subject, other)} />
    : (
      <Hero
        action={<ScreenHelp id="saldo-detalle" onHero />}
        back title={mine ? other : only.heading}
        {...(only.total !== 0 && { figure: formatMoney(Math.abs(only.total), only.currencyCode) })}
        {...(mine && { caption: only.total === 0 ? es.balances.evenNow : only.total > 0 ? es.balances.youOweNow : es.balances.owesYouNow })}
      />
    );

  return (
    <Screen back hero={hero} refresh={refresh}>
      {lines.isError && <Help>{isOffline(lines.error) ? es.problem.noSignal : es.problem.loadFailed}</Help>}
      {sections.map((s) => (
        <CurrencySection
          key={s.currencyCode} {...s} titled={several} memberId={memberId} otherId={otherId} meId={me.id} people={people} nameOf={nameOf}
          payments={payments.data} categoryOf={categoryOf} today={info.data.today}
        />
      ))}
    </Screen>
  );
}
