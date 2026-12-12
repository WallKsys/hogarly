import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { canEditExpense } from '@/domain/permissions';
import { formatPercent, fromWeight } from '@/domain/split';
import { useSession } from '@/features/auth/SessionProvider';
import { fetchHouseholdInfo, householdInfoKey } from '@/features/expenses/api';
import { useMembers } from '@/features/members/useMembers';
import { fetchRecurring, recurringKey, saveRecurring } from '@/features/recurring/api';
import { RecurringForm } from '@/features/recurring/RecurringForm';
import { ruleText } from '@/features/recurring/ruleText';
import { toInput } from '@/features/recurring/split';
import { es } from '@/i18n/es';
import { formatDate, formatMoney } from '@/i18n/format';
import { errorText } from '@/lib/api';
import { BigFigure, Button, ErrorText, Help, InfoRow, LinkButton } from '@/ui/controls';
import { QueryStatus } from '@/ui/QueryStatus';
import { useSave } from '@/ui/useSave';

/** Un fijo: sus datos, y editarlo o terminarlo si quien mira puede. */
export function RecurringDetail({ id, onDone }: { id: string; onDone: () => void }) {
  const { userId } = useSession();
  const recurring = useQuery({ queryKey: recurringKey(userId), queryFn: fetchRecurring });
  const info = useQuery({ queryKey: householdInfoKey(userId), queryFn: fetchHouseholdInfo });
  const { query: members, me } = useMembers();
  const [mode, setMode] = useState<'view' | 'edit' | 'end'>('view');
  const fijo = recurring.data?.find((r) => r.id === id);
  const end = useSave(() => saveRecurring(toInput(fijo!, { endsOn: info.data!.today })), onDone);

  if (!recurring.data || !info.data || !members.data) return <QueryStatus query={[recurring, info, members].find((q) => !q.data) ?? recurring} />;
  if (!fijo) return <Help>{es.recurring.gone}</Help>;
  if (mode === 'edit') return <RecurringForm recurring={fijo} onDone={() => setMode('view')} />;

  const author = members.data.members.find((m) => m.id === fijo.createdById);
  const canEdit = me !== undefined && (author ? canEditExpense(me, author, fijo.scope) : me.role === 'admin');
  const money = formatMoney(fijo.estimatedMinor, info.data.currencyCode, info.data.exponent);
  const payer = members.data.members.find((m) => m.id === fijo.paidById)?.name ?? '';
  return (
    <>
      <InfoRow label={fijo.concept} detail={`${fijo.categoryName} · ${fijo.methodName}`} />
      <BigFigure label={es.recurring.estimated} value={money} />
      <InfoRow label={ruleText(fijo.dateRule)} detail={fijo.autoConfirm ? es.recurring.auto : undefined} />
      <InfoRow label={es.recurring.paidBy} detail={payer} />
      <Help>{fijo.splitBasis === null ? es.recurring.sameSplit : es.recurring.ownSplit}</Help>
      {fijo.splitBasis !== null && fijo.shares.map((s) => (
        <InfoRow
          key={s.memberId} label={members.data.members.find((m) => m.id === s.memberId)?.name ?? ''}
          detail={fijo.splitBasis === 'percentage' ? `${formatPercent(fromWeight('percentage', s.weight))} %` : es.recurring.equalPart}
        />
      ))}
      {fijo.endsOn !== null && <Help>{es.recurring.endedOn(formatDate(fijo.endsOn))}</Help>}
      {canEdit && <Button label={es.recurring.edit} onPress={() => setMode('edit')} />}
      {canEdit && fijo.endsOn === null && mode === 'view' && <LinkButton label={es.recurring.end} onPress={() => setMode('end')} />}
      {mode === 'end' && (
        <>
          <Help>{es.recurring.endAsk}</Help>
          <ErrorText>{errorText(end.error)}</ErrorText>
          <Button label={es.recurring.endYes} disabled={end.isPending} onPress={() => end.mutate(undefined)} />
          <LinkButton label={es.expenses.cancel} onPress={() => setMode('view')} />
        </>
      )}
    </>
  );
}
