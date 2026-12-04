// El reparto del hogar: se cambia completo, con todos los miembros activos a la vez (de a uno, los
// porcentajes nunca suman 100). Los imports llevan la extensión porque Deno también carga este archivo.
import { checkSplit, toWeight, type SplitBasis } from './split.ts';

/** `value`: 1 o 0 en partes iguales; centésimas en porcentajes. */
export type SplitValue = { memberId: string; value: number };
export type SplitChange =
  | { ok: true; weights: { memberId: string; weight: number }[] }
  | { ok: false; error: 'members_mismatch' | 'split_total'; remaining?: number };

/** `activeIds`: las personas activas del hogar. Cada una aparece una vez; el fondo no tiene parte. */
export function planSplitChange(activeIds: string[], basis: SplitBasis, values: SplitValue[]): SplitChange {
  const given = values.map((v) => v.memberId).sort();
  if (JSON.stringify(given) !== JSON.stringify([...activeIds].sort())) return { ok: false, error: 'members_mismatch' };
  const check = checkSplit(basis, values.map((v) => v.value));
  if (!check.ok) return { ok: false, error: 'split_total', remaining: check.remaining };
  return { ok: true, weights: values.map((v) => ({ memberId: v.memberId, weight: toWeight(basis, v.value) })) };
}

/** Con qué parte entra quien se suma: en partes iguales participa; con porcentajes, 0 hasta que se reparte. */
export const initialWeight = (basis: SplitBasis): number => (basis === 'percentage' ? 0 : 1);
