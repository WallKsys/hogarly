import type { Input } from '@/contract';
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
