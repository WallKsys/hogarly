import { useRouter } from 'expo-router';
import { useQueries } from '@tanstack/react-query';
import { useState } from 'react';
import { useSession } from '@/features/auth/SessionProvider';
import { balancesKey, fetchBalances } from '@/features/balances/api';
import { minimalTransfers } from '@/domain/transfers';
import { useBalances } from '@/features/balances/useBalances';
import { useRoster } from '@/features/balances/useRoster';
import { PaymentsSection } from '@/features/payments/PaymentsSection';
import { es } from '@/i18n/es';
import { formatDate, formatMoney } from '@/i18n/format';
import { Chips, Help, Label, Row } from '@/ui/controls';
import { QueryStatus } from '@/ui/QueryStatus';

/** Quién le debe a quién, con cada persona; tocar una abre el detalle. Si el hogar es abierto, también cómo saldar todo. */
export function Saldos() {
  const router = useRouter();
  const { userId } = useSession();
  const { me, members, people, former } = useRoster();
  const [picked, setPicked] = useState<string | null>(null);
  const { pairs, transfers, info } = useBalances(picked);
  // Un ex miembro a mi cargo solo se ofrece si todavía tiene saldos: si no, no hay nada que ver.
  const wards = former.filter((f) => me !== undefined && f.guardianId === me.id);
  const wardPairs = useQueries({ queries: wards.map((w) => ({ queryKey: balancesKey(userId, w.id), queryFn: () => fetchBalances(w.id) })) });
  const wardsWithBalance = new Set(wards.filter((w, i) => w.id === picked || wardPairs[i]?.data?.some((p) => p.owedMinor !== 0)).map((w) => w.id));

  if (!members.data || !me || !info.data || !pairs.data) {
    return <QueryStatus query={[members, info, pairs].find((q) => !q.data) ?? pairs} />;
  }
  const subject = people.find((m) => m.id === (picked ?? me.id)) ?? me;
  const represented = people.filter((m) => m.id === me.id || (m.guardianId === me.id && (!former.some((f) => f.id === m.id) || wardsWithBalance.has(m.id))));
  const nameOf = (id: string) => people.find((m) => m.id === id)?.name ?? es.balances.exMember;
  const money = (minor: number) => formatMoney(Math.abs(minor), info.data.currencyCode, info.data.exponent);
  const rows = pairs.data.filter((p) => p.owedMinor !== 0).sort((a, b) => Math.abs(b.owedMinor) - Math.abs(a.owedMinor));
  const label = (otherId: string, owedMinor: number) => {
    const other = nameOf(otherId);
    if (subject.id === me.id) return owedMinor > 0 ? es.balances.youOwe(other, money(owedMinor)) : es.balances.owesYou(other, money(owedMinor));
    return owedMinor > 0 ? es.balances.owes(subject.name, other, money(owedMinor)) : es.balances.owes(other, subject.name, money(owedMinor));
  };
  const settleAll = minimalTransfers(transfers.data ?? []);
  const { startsOn, endsOn } = info.data.period;
  return (
    <>
      <Label>{es.balances.title}</Label>
      <Help>{`${formatDate(startsOn)} – ${formatDate(endsOn)}`}</Help>
      {pairs.isError && <Help>{es.balances.lastRead(new Date(pairs.dataUpdatedAt).toLocaleString('es-AR', { dateStyle: 'short', timeStyle: 'short' }))}</Help>}
      <PaymentsSection meId={me.id} people={people} money={money} />
      {represented.length > 1 && (
        <Chips
          label={es.balances.forMember}
          options={represented.map((m) => ({ value: m.id, label: m.id === me.id ? es.balances.me : m.name }))}
          value={subject.id}
          onChange={(id) => setPicked(id === me.id ? null : id)}
        />
      )}
      {rows.length === 0
        ? <Help>{es.balances.settled}</Help>
        : rows.map((p) => (
          <Row
            key={p.otherId} label={label(p.otherId, p.owedMinor)}
            onPress={() => router.push({ pathname: '/saldos/[otherId]', params: { otherId: p.otherId, member: subject.id } })}
          />
        ))}
      {settleAll.length > 0 && (
        <>
          <Label>{es.balances.transfersTitle}</Label>
          {settleAll.map((t) => <Help key={`${t.fromId}-${t.toId}`}>{es.balances.transferLine(nameOf(t.fromId), nameOf(t.toId), money(t.amountMinor))}</Help>)}
        </>
      )}
    </>
  );
}
