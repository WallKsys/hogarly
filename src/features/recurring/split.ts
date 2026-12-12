import type { Input } from '@/domain/api';
import { fromWeight } from '@/domain/split';
import type { Recurring } from '@/features/recurring/api';

type Split = Input<'saveRecurring'>['split'];

/** El reparto que ya tiene un fijo, como se manda para guardar: lo común sigue al hogar; lo demás, sus partes. */
export function existingSplit(fijo: Recurring): Split {
  if (fijo.scope === 'common' || fijo.splitBasis === null) return { scope: 'common' };
  if (fijo.scope === 'personal') return { scope: 'personal', memberId: fijo.shares[0]!.memberId };
  const basis = fijo.splitBasis;
  return { scope: 'partial', basis, parts: fijo.shares.map((s) => ({ memberId: s.memberId, value: fromWeight(basis, s.weight) })) };
}

/** Guardar el fijo tal cual está (con la versión abierta), cambiando solo lo que se pida. */
export function toInput(fijo: Recurring, change: Partial<Input<'saveRecurring'>> = {}): Input<'saveRecurring'> {
  return {
    id: fijo.id, version: fijo.version, concept: fijo.concept, categoryId: fijo.categoryId, methodId: fijo.methodId,
    ...(fijo.cardId && { cardId: fijo.cardId }), paidById: fijo.paidById, estimated: fijo.estimatedMinor, dateRule: fijo.dateRule,
    autoConfirm: fijo.autoConfirm, split: existingSplit(fijo), startsOn: fijo.startsOn, ...(fijo.endsOn && { endsOn: fijo.endsOn }), ...change,
  };
}
