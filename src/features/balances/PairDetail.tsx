import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useSession } from '@/features/auth/SessionProvider';
import { detailKey, fetchDetail, type BalanceLine } from '@/features/balances/api';
import { fetchHouseholdInfo, householdInfoKey } from '@/features/expenses/api';
import { useMembers } from '@/features/members/useMembers';
import { es } from '@/i18n/es';
import { formatDate, formatMoney } from '@/i18n/format';
import { Help, InfoRow, Label, Row } from '@/ui/controls';
import { QueryStatus } from '@/ui/QueryStatus';

/** Lo que `memberId` y `otherId` se deben, renglón por renglón. Los pagos sin confirmar van aparte y no suman. */
export function PairDetail({ memberId, otherId }: { memberId: string; otherId: string }) {
  const router = useRouter();
  const { userId } = useSession();
  const { me, query: members } = useMembers();
  const info = useQuery({ queryKey: householdInfoKey(userId), queryFn: fetchHouseholdInfo });
  const lines = useQuery({ queryKey: detailKey(userId, memberId, otherId), queryFn: () => fetchDetail(memberId, otherId) });

  if (!members.data || !me || !info.data || !lines.data) return <QueryStatus query={[members, info, lines].find((q) => !q.data) ?? lines} />;
  const everyone = members.data.members;
  const nameOf = (id: string) => everyone.find((m) => m.id === id)?.name ?? es.balances.exMember;
  const { currencyCode, exponent } = info.data;
  const money = (minor: number) => formatMoney(Math.abs(minor), currencyCode, exponent);
  const counted = lines.data.filter((l) => !l.pending);
  const pending = lines.data.filter((l) => l.pending);
  const total = counted.reduce((sum, l) => sum + l.amountMinor, 0);
  const other = nameOf(otherId);
  const subject = nameOf(memberId);

  const heading = total === 0 ? es.balances.detailTotalZero(other)
    : memberId === me.id ? (total > 0 ? es.balances.detailTotalOwes(other, money(total)) : es.balances.detailTotalOwed(other, money(total)))
    : (total > 0 ? es.balances.owes(subject, other, money(total)) : es.balances.owes(other, subject, money(total)));

  const row = (l: BalanceLine, index: number) => {
    const title = l.kind === 'payment' ? es.balances.payment : l.concept ?? es.balances.noConcept;
    const detail = [
      `${l.amountMinor < 0 ? '−' : ''}${money(l.amountMinor)}`,
      formatDate(l.occurredOn),
      l.installmentCount > 1 ? es.balances.installment(l.installmentNumber, l.installmentCount) : null,
      l.kind === 'refund' ? es.balances.refund : null,
    ].filter(Boolean).join(' · ');
    const key = `${l.purchaseId ?? l.paymentId}-${l.installmentNumber}-${index}`;
    return l.purchaseId !== null && l.concept !== null
      ? <Row key={key} label={title} detail={detail} onPress={() => router.push({ pathname: '/gasto/[id]', params: { id: l.purchaseId! } })} />
      : <InfoRow key={key} label={title} detail={detail} />;
  };

  return (
    <>
      <Label>{heading}</Label>
      {lines.isError && <Help>{es.offline.title}</Help>}
      {lines.data.length === 0 && <Help>{es.balances.empty}</Help>}
      {counted.map(row)}
      {pending.length > 0 && (
        <>
          <Label>{es.balances.pendingTitle}</Label>
          {pending.map(row)}
        </>
      )}
    </>
  );
}
