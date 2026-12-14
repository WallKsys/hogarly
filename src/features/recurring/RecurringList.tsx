import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useState } from 'react';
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
import { categoriesKey, fetchCategories } from '@/features/household/categories';
import { CategoryMark } from '@/ui/CategoryMark';
import { Button, Card, Circle, Empty, ErrorText, Group, Help, InfoRow, LinkButton, Row, SectionTitle } from '@/ui/controls';
import { Action, ActionBar } from '@/ui/ActionBar';
import { applyOrder, Paginator, SortToggle, usePagination, type SortOrder } from '@/ui/Paginator';
import { PeriodSwitcher } from '@/ui/PeriodSwitcher';
import { QueryStatus } from '@/ui/QueryStatus';
import { useTheme } from '@/ui/theme';
import { useSave } from '@/ui/useSave';

const PAGE_SIZE = 10;

/** Los fijos: lo que toca confirmar este período y todos los que hay. */
export function RecurringList() {
  const router = useRouter();
  const { userId } = useSession();
  const info = useQuery({ queryKey: householdInfoKey(userId), queryFn: fetchHouseholdInfo });
  const cycles = useQuery({ queryKey: cyclesKey(userId), queryFn: fetchCycles });
  const recurring = useQuery({ queryKey: recurringKey(userId), queryFn: fetchRecurring });
  const { query: members, me } = useMembers();
  const [picked, setPicked] = useState<string | null>(null);
  const [order, setOrder] = useState<SortOrder>('desc');
  const cycleList = cycles.data ?? [];
  const current = cycleList.find((c) => info.data && c.startsOn <= info.data.today && info.data.today <= c.endsOn) ?? cycleList.at(-1);
  const cycle = cycleList.find((c) => c.id === picked) ?? current;
  const occurrences = useQuery({
    queryKey: occurrencesKey(userId, cycle?.id ?? null),
    queryFn: () => fetchOccurrences(cycle!.id),
    enabled: cycle !== undefined,
  });
  const pendingQuery = useQuery({ queryKey: occurrencesKey(userId, 'pending'), queryFn: fetchPendingOccurrences });
  const [asking, setAsking] = useState<string | null>(null);
  // Solo para el ícono: sin ellas la fila se ve igual, con la inicial.
  const categories = useQuery({ queryKey: categoriesKey(userId), queryFn: fetchCategories });
  const { colors } = useTheme();
  const skip = useSave((id: string) => skipOccurrence({ occurrenceId: id }), () => setAsking(null));

  const byId = new Map((recurring.data ?? []).map((r) => [r.id, r]));
  const list: Occurrence[] = occurrences.data ?? [];
  // Lo pendiente de cualquier período (lo que quedó sin confirmar no se pierde al cambiar de período).
  const open = applyOrder((pendingQuery.data ?? []).filter((o) => byId.has(o.recurringId)), order);
  const closed = applyOrder(list.filter((o) => o.status !== 'pending' && byId.has(o.recurringId)), order);
  const allRecurring = applyOrder(recurring.data ?? [], order);
  const pagedOpen = usePagination(open, PAGE_SIZE, order);
  const pagedAll = usePagination(allRecurring, PAGE_SIZE, order);

  if (!info.data || !recurring.data || !members.data || !pendingQuery.data) {
    return <QueryStatus query={[info, recurring, members, pendingQuery].find((q) => !q.data) ?? info} />;
  }
  const cycleIndex = cycle ? cycleList.indexOf(cycle) : -1;
  const mine = (r: Recurring) => {
    const author = members.data.members.find((m) => m.id === r.createdById);
    return me !== undefined && (author ? canEditExpense(me, author, r.scope) : me.role === 'admin');
  };

  const mark = (fijo: Recurring) => (
    <Circle><CategoryMark category={categories.data?.find((c) => c.id === fijo.categoryId) ?? { name: fijo.categoryName }} color={colors.accent} /></Circle>
  );

  return (
    <>
      <Button label={es.recurring.add} onPress={() => router.push({ pathname: '/carga', params: { tipo: 'fijo' } })} />
      {cycle ? (
        <PeriodSwitcher
          label={`${formatDate(cycle.startsOn)} – ${formatDate(cycle.endsOn)}`}
          {...(cycleIndex > 0 && { onPrevious: () => setPicked(cycleList[cycleIndex - 1]!.id) })}
          {...(cycleIndex < cycleList.length - 1 && { onNext: () => setPicked(cycleList[cycleIndex + 1]!.id) })}
        />
      ) : null}
      {open.length > 1 || allRecurring.length > 1 ? <SortToggle order={order} onChange={setOrder} /> : null}
      <SectionTitle>{es.recurring.toConfirm}</SectionTitle>
      {open.length === 0 && <Empty>{es.recurring.nothingToConfirm}</Empty>}
      {pagedOpen.visible.map((o) => {
        const fijo = byId.get(o.recurringId)!;
        return (
          <Card key={o.id}>
            <Row
              label={fijo.concept} detail={`${es.recurring.expected} ${formatDate(o.expectedOn)}`} amount={formatMoney(o.estimatedMinor, o.currencyCode)}
              leading={mark(fijo)} onPress={() => router.push(`/fijo/${fijo.id}`)}
            />
            <PendingActions
              fijo={fijo} canSkip={mine(fijo)} asking={asking === o.id} busy={skip.isPending}
              onConfirm={() => router.push(`/fijo/confirmar/${o.id}`)} onAsk={() => setAsking(o.id)} onCancel={() => setAsking(null)}
              onSkip={() => skip.mutate(o.id)}
            />
          </Card>
        );
      })}
      <Paginator
        page={pagedOpen.page}
        totalPages={pagedOpen.totalPages}
        totalItems={pagedOpen.totalItems}
        showAll={pagedOpen.showAll}
        onPage={pagedOpen.setPage}
        onToggleShowAll={pagedOpen.toggleShowAll}
      />
      <ErrorText>{errorText(skip.error)}</ErrorText>
      {closed.length > 0 && (
        <Group>
          {closed.map((o) => {
            const fijo = byId.get(o.recurringId)!;
            const status = o.status === 'confirmed' ? es.recurring.confirmed : es.recurring.skipped;
            return (
              <Row
                key={o.id} label={fijo.concept} detail={status} leading={mark(fijo)}
                amount={formatMoney(o.paid?.amountMinor ?? o.estimatedMinor, o.paid?.currencyCode ?? o.currencyCode)}
                onPress={() => router.push(`/fijo/${fijo.id}`)}
              />
            );
          })}
        </Group>
      )}

      {recurring.data.length === 0 ? (
        <Group title={es.recurring.all}><InfoRow label={es.recurring.none} /></Group>
      ) : (
        <>
          <Group title={es.recurring.all}>
            {pagedAll.visible.map((r) => (
              <Row
                key={r.id} label={r.concept} onPress={() => router.push(`/fijo/${r.id}`)} amount={formatMoney(r.estimatedMinor, r.currencyCode)} leading={mark(r)}
                detail={[ruleText(r.dateRule), r.autoConfirm ? es.recurring.auto : null, r.visibility === 'private' ? es.recurring.private : null]
                  .filter(Boolean).join(' · ')}
              />
            ))}
          </Group>
          <Paginator
            page={pagedAll.page}
            totalPages={pagedAll.totalPages}
            totalItems={pagedAll.totalItems}
            showAll={pagedAll.showAll}
            onPage={pagedAll.setPage}
            onToggleShowAll={pagedAll.toggleShowAll}
          />
        </>
      )}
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
        <Help>{`${fijo.concept}: ${es.recurring.skipAsk}`}</Help>
        <Button label={es.recurring.skipYes} disabled={busy} onPress={onSkip} />
        <LinkButton label={es.recurring.skipNo} onPress={onCancel} />
      </>
    );
  }
  return (
    <ActionBar>
      <Action icon="check" label={es.recurring.confirm} onPress={onConfirm} />
      <Action icon="calendar-remove-outline" label={es.recurring.skip} onPress={onAsk} />
    </ActionBar>
  );
}
