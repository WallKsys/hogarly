import { useRouter } from 'expo-router';
import { useQueries } from '@tanstack/react-query';
import { useState } from 'react';
import { useSession } from '@/features/auth/SessionProvider';
import { balancesKey, fetchBalances } from '@/features/balances/api';
import { byCurrency } from '@/domain/currencies';
import { minimalTransfers } from '@/domain/transfers';
import { netHeading } from '@/features/balances/net';
import { OutboxBanner } from '@/features/outbox/OutboxBanner';
import { useBalances } from '@/features/balances/useBalances';
import { useRoster } from '@/features/balances/useRoster';
import { PaymentsSection } from '@/features/payments/PaymentsSection';
import { es } from '@/i18n/es';
import { formatDate, formatMoney } from '@/i18n/format';
import { Chips, Empty, Group, Help, InfoRow, Initial, Row, Screen } from '@/ui/controls';
import { Hero } from '@/ui/Hero';
import { QueryStatus } from '@/ui/QueryStatus';
import { useRefresh } from '@/features/recurring/useRefresh';
import { ScreenHelp } from '@/features/help/ScreenHelp';

/** Quién le debe a quién, con cada persona; tocar una abre el detalle. Si el hogar es abierto, también cómo saldar todo. */
export function Saldos() {
  const router = useRouter();
  const { userId } = useSession();
  const { me, members, people, former } = useRoster();
  const [picked, setPicked] = useState<string | null>(null);
  const refresh = useRefresh();
  const { pairs, transfers, info } = useBalances(picked);
  // Un ex miembro a mi cargo solo se ofrece si todavía tiene saldos: si no, no hay nada que ver.
  const wards = former.filter((f) => me !== undefined && f.guardianId === me.id);
  const wardPairs = useQueries({ queries: wards.map((w) => ({ queryKey: balancesKey(userId, w.id), queryFn: () => fetchBalances(w.id) })) });
  const wardsWithBalance = new Set(wards.filter((w, i) => w.id === picked || wardPairs[i]?.data?.some((p) => p.owedMinor !== 0)).map((w) => w.id));

  if (!members.data || !me || !info.data || !pairs.data) {
    return (
      <Screen tab title={es.balances.tab} action={<ScreenHelp id="saldos" />} refresh={refresh}>
        <OutboxBanner />
        <QueryStatus query={[members, info, pairs].find((q) => !q.data) ?? pairs} />
      </Screen>
    );
  }
  const subject = people.find((m) => m.id === (picked ?? me.id)) ?? me;
  // Primero quien mira; el resto, por orden alfabético.
  const represented = people.filter((m) => m.id === me.id || (m.guardianId === me.id && (!former.some((f) => f.id === m.id) || wardsWithBalance.has(m.id))))
    .sort((a, b) => Number(b.id === me.id) - Number(a.id === me.id) || a.name.localeCompare(b.name, 'es'));
  const nameOf = (id: string) => people.find((m) => m.id === id)?.name ?? es.balances.exMember;
  const money = (minor: number, currencyCode: string) => formatMoney(Math.abs(minor), currencyCode);
  // Cada moneda por su lado: nada las suma ni compensa una con otra.
  const home = info.data.currencyCode;
  const groups = byCurrency(pairs.data.filter((p) => p.owedMinor !== 0), home);
  const rows = groups.flatMap((g) => [...g.items].sort((a, b) => Math.abs(b.owedMinor) - Math.abs(a.owedMinor)));
  const label = (otherId: string, owedMinor: number, currencyCode: string) => {
    const other = nameOf(otherId);
    const amount = money(owedMinor, currencyCode);
    if (subject.id === me.id) return owedMinor > 0 ? es.balances.youOwe(other, amount) : es.balances.owesYou(other, amount);
    return owedMinor > 0 ? es.balances.owes(subject.name, other, amount) : es.balances.owes(other, subject.name, amount);
  };
  const direction = (owedMinor: number) => {
    if (subject.id === me.id) return owedMinor > 0 ? es.balances.youOweShort : es.balances.owesYouShort;
    return owedMinor > 0 ? es.balances.owesShort(subject.name) : es.balances.owedToShort(subject.name);
  };
  const settleAll = byCurrency(transfers.data ?? [], home)
    .flatMap((g) => minimalTransfers(g.items).map((t) => ({ ...t, currencyCode: g.currencyCode })));
  const { startsOn, endsOn } = info.data.period;
  const subjectName = subject.id === me.id ? null : subject.name;
  const heading = (items: { owedMinor: number }[], currencyCode: string) => {
    const net = netHeading(items, subjectName);
    if (net.minor !== null) return { id: currencyCode, title: net.title, figure: money(net.minor, currencyCode) };
    // Sin número, con varias monedas, hay que decir de cuál habla.
    return { id: currencyCode, title: groups.length > 1 ? `${net.title} · ${currencyCode}` : net.title };
  };
  const [first, ...more] = groups.length === 0 ? [heading([], home)] : groups.map((g) => heading(g.items, g.currencyCode));
  return (
    <Screen
      refresh={refresh}
      tab
      hero={(
        <Hero
          action={<ScreenHelp id="saldos" onHero />}
          {...first!}
          more={more}
          caption={`${es.balances.title} · ${formatDate(startsOn)} – ${formatDate(endsOn)}`}
        />
      )}
    >
      <OutboxBanner />
      {pairs.isError && <Help>{es.balances.lastRead(new Date(pairs.dataUpdatedAt).toLocaleString('es-AR', { dateStyle: 'short', timeStyle: 'short' }))}</Help>}
      <PaymentsSection meId={me.id} people={people} />
      {represented.length > 1 && (
        <Chips
          label={es.balances.forMember}
          options={represented.map((m) => ({ value: m.id, label: m.id === me.id ? es.balances.me : m.name }))}
          value={subject.id}
          onChange={(id) => setPicked(id === me.id ? null : id)}
        />
      )}
      {rows.length === 0
        ? <Empty>{es.balances.settled}</Empty>
        : rows.map((p) => (
          <Row
            key={`${p.otherId}-${p.currencyCode}`} label={nameOf(p.otherId)} detail={direction(p.owedMinor)}
            name={label(p.otherId, p.owedMinor, p.currencyCode)}
            leading={<Initial name={nameOf(p.otherId)} />} amount={money(p.owedMinor, p.currencyCode)} positive={p.owedMinor < 0}
            onPress={() => router.push({ pathname: '/saldos/[otherId]', params: { otherId: p.otherId, member: subject.id } })}
          />
        ))}
      {settleAll.length > 0 && (
        <Group title={es.balances.transfersTitle}>
          {settleAll.map((t) => (
            <InfoRow
              key={`${t.fromId}-${t.toId}-${t.currencyCode}`}
              label={es.balances.transferLine(nameOf(t.fromId), nameOf(t.toId), money(t.amountMinor, t.currencyCode))}
            />
          ))}
        </Group>
      )}
    </Screen>
  );
}
