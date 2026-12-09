import { useState } from 'react';
import type { Input } from '@/domain/api';
import { proposeParticipants, type Scope } from '@/domain/expenseSplit';
import type { Member } from '@/domain/permissions';
import { checkSplit, type SplitBasis } from '@/domain/split';
import type { Household } from '@/features/members/api';
import type { Method } from '@/features/payment-methods/api';
import { rowValue, type SplitRow } from '@/ui/SplitEditor';

type RowState = Partial<Pick<SplitRow, 'participates' | 'percentText'>>;
export type SplitInput = Input<'createPurchase'>['split'];

/**
 * A quién corresponde un gasto o un reintegro sin vincular: lo propone el medio (o la tarjeta) y
 * siempre se puede cambiar. `props` va tal cual a `SplitChoice`; `split()` arma lo que se manda.
 */
export function useSplitChoice({ household, me, method, card }: {
  household: Household;
  me: Member;
  method: Method;
  card: Method['cards'][number] | null;
}) {
  const [userScope, setUserScope] = useState<Scope | null>(null);
  const [personalId, setPersonalId] = useState<string | null>(null);
  const [basis, setBasis] = useState<SplitBasis>('equal');
  const [rowStates, setRowStates] = useState<Record<string, RowState>>({});
  const persons = household.members.filter((m) => m.kind === 'person');

  const mode = card?.splitMode ?? method.splitMode;
  const proposal = proposeParticipants({
    mode, assignedId: card?.splitMode ? card.assignedId : method.assignedId, cardHolderId: card?.holderId ?? null, creatorId: me.id,
    household: { basis: household.basis, members: persons.map((p) => ({ id: p.id, weight: p.weight })) },
  });
  const proposedScope: Scope | null = mode === 'household_rule' ? 'common' : proposal ? 'personal' : null;
  const scope = userScope ?? proposedScope;
  const personal = personalId ?? (mode !== 'household_rule' && proposal ? proposal[0]!.memberId : null);

  const rows: SplitRow[] = persons.map((p) => ({
    id: p.id, label: p.name, participates: rowStates[p.id]?.participates ?? true, percentText: rowStates[p.id]?.percentText ?? '',
  }));
  const values = rows.map((r) => rowValue(basis, r));
  const partialOk = values.every((v) => v !== null) && checkSplit(basis, values as number[]).ok;
  const ok = scope === 'common' || (scope === 'personal' && personal !== null) || (scope === 'partial' && partialOk);

  const split = (): SplitInput | null => {
    if (!ok || scope === null) return null;
    return scope === 'common' ? { scope }
      : scope === 'personal' ? { scope, memberId: personal! }
      : { scope, basis, parts: rows.map((r, i) => ({ memberId: r.id, value: values[i]! })) };
  };

  return {
    ok,
    split,
    props: {
      scope, onScope: setUserScope, persons, personalId: personal, onPersonal: setPersonalId, basis, onBasis: setBasis, rows,
      onRow: (rowId: string, change: RowState) => setRowStates((state) => ({ ...state, [rowId]: { ...state[rowId], ...change } })),
    },
  };
}
