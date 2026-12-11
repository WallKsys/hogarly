import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { Fragment, useState } from 'react';
import { canEditExpense } from '@/domain/permissions';
import { useSession } from '@/features/auth/SessionProvider';
import { cyclesKey, fetchCycles, fetchHouseholdInfo, householdInfoKey } from '@/features/expenses/api';
import { useMembers } from '@/features/members/useMembers';
import {
  fetchOccurrences, fetchPendingOccurrences, fetchRecurring, occurrencesKey, recurringKey, skipOccurrence, type Occurrence, type Recurring,
} from '@/features/recurring/api';
import { ruleText } from '@/features/recurring/ruleText';
import { es } from '@/i18n/es';
import { formatDate, formatMoney } from '@/i18n/format';
import { errorText } from '@/lib/api';
import { Button, ErrorText, Help, Label, LinkButton, Row } from '@/ui/controls';
import { QueryStatus } from '@/ui/QueryStatus';
import { useSave } from '@/ui/useSave';

/** Los fijos: lo que toca confirmar este período y todos los que hay. */
export function RecurringList() {
  const router = useRouter();
  const { userId } = useSession();
  const info = useQuery({ queryKey: householdInfoKey(userId), queryFn: fetchHouseholdInfo });
  const cycles = useQuery({ queryKey: cyclesKey(userId), queryFn: fetchCycles });
  const recurring = useQuery({ queryKey: recurringKey(userId), queryFn: fetchRecurring });
  const { query: members, me } = useMembers();
  const cycle = cycles.data?.find((c) => info.data && c.startsOn <= info.data.today && info.data.today <= c.endsOn);
  const occurrences = useQuery({
    queryKey: occurrencesKey(userId, cycle?.id ?? null),
    queryFn: () => fetchOccurrences(cycle!.id),
    enabled: cycle !== undefined,
  });
  const pendingQuery = useQuery({ queryKey: occurrencesKey(userId, 'pending'), queryFn: fetchPendingOccurrences });
  const [asking, setAsking] = useState<string | null>(null);
  const skip = useSave((id: string) => skipOccurrence({ occurrenceId: id }), () => setAsking(null));

  if (!info.data || !recurring.data || !members.data || !pendingQuery.data) {
    return <QueryStatus query={[info, recurring, members, pendingQuery].find((q) => !q.data) ?? info} />;
  }
  const { currencyCode, exponent } = info.data;
  const money = (minor: number) => formatMoney(minor, currencyCode, exponent);
  const byId = new Map(recurring.data.map((r) => [r.id, r]));
  const mine = (r: Recurring) => {
    const author = members.data.members.find((m) => m.id === r.createdById);
    return me !== undefined && (author ? canEditExpense(me, author, r.scope) : me.role === 'admin');
  };
  const list: Occurrence[] = occurrences.data ?? [];
  // Lo pendiente de cualquier período (lo que quedó sin confirmar no se pierde al cambiar de período).
  const open = pendingQuery.data.filter((o) => byId.has(o.recurringId));
  const closed = list.filter((o) => o.status !== 'pending' && byId.has(o.recurringId));

  return (
    <>
      <Label>{es.recurring.toConfirm}</Label>
      {open.length === 0 && <Help>{es.recurring.nothingToConfirm}</Help>}
      {open.map((o) => {
        const fijo = byId.get(o.recurringId)!;
        return (
          <Fragment key={o.id}>
            <Row
              label={fijo.concept} detail={`${money(o.estimatedMinor)} · ${es.recurring.expected} ${formatDate(o.expectedOn)}`}
              onPress={() => router.push(`/fijo/${fijo.id}`)}
            />
            <PendingActions
              fijo={fijo} canSkip={mine(fijo)} asking={asking === o.id} busy={skip.isPending}
              onConfirm={() => router.push(`/fijo/confirmar/${o.id}`)} onAsk={() => setAsking(o.id)} onCancel={() => setAsking(null)}
              onSkip={() => skip.mutate(o.id)}
            />
          </Fragment>
        );
      })}
      <ErrorText>{errorText(skip.error)}</ErrorText>
      {closed.map((o) => {
        const fijo = byId.get(o.recurringId)!;
        const status = o.status === 'confirmed' ? es.recurring.confirmed : es.recurring.skipped;
        return <Row key={o.id} label={fijo.concept} detail={`${status} · ${money(o.estimatedMinor)}`} onPress={() => router.push(`/fijo/${fijo.id}`)} />;
      })}

      <Label>{es.recurring.all}</Label>
      {recurring.data.length === 0 && <Help>{es.recurring.none}</Help>}
      {recurring.data.map((r) => (
        <Row
          key={r.id} label={r.concept} onPress={() => router.push(`/fijo/${r.id}`)}
          detail={[money(r.estimatedMinor), ruleText(r.dateRule), r.autoConfirm ? es.recurring.auto : null, r.visibility === 'private' ? es.recurring.private : null]
            .filter(Boolean).join(' · ')}
        />
      ))}
      <Button label={es.recurring.add} onPress={() => router.push('/fijo/nuevo')} />
    </>
  );
}

function PendingActions({ fijo, canSkip, asking, busy, onConfirm, onAsk, onCancel, onSkip }: {
  fijo: Recurring; /** Quien puede editar el fijo puede confirmarlo o saltearlo. */ canSkip: boolean; asking: boolean; busy: boolean;
  onConfirm: () => void; onAsk: () => void; onCancel: () => void; onSkip: () => void;
}) {
  if (!canSkip) return null;
  if (asking) {
    return (
      <>
        <Help>{`${es.recurring.skipAsk} (${fijo.concept})`}</Help>
        <Button label={es.recurring.skipYes} disabled={busy} onPress={onSkip} />
        <LinkButton label={es.recurring.skipNo} onPress={onCancel} />
      </>
    );
  }
  return (
    <>
      <Button label={es.recurring.confirm} onPress={onConfirm} />
      <LinkButton label={es.recurring.skip} onPress={onAsk} />
    </>
  );
}
