// Quien sale deja su parte a los que quedan (diseño 5.3). La función decide con esto y la app lo
// muestra como propuesta. Los imports llevan la extensión porque Deno también carga este archivo.
import { fromWeight, type SplitBasis } from './split.ts';
import type { SplitValue } from './splitChange.ts';

/** Una persona activa del hogar, con su peso como en la base. El fondo no tiene parte. */
export type SharePerson = { id: string; weight: number };

const WHOLE = 10_000;

/** Si la salida cambia el reparto. */
export function exitTakesShare(basis: SplitBasis, people: SharePerson[], leaverId: string): boolean {
  const leaver = people.find((p) => p.id === leaverId);
  if (!leaver || leaver.weight <= 0) return false;
  return basis === 'percentage' || !people.some((p) => p.id !== leaverId && p.weight > 0);
}

/** El reparto de los que quedan, en el orden de `people` y en las unidades de la app. */
export function proposeExitSplit(basis: SplitBasis, people: SharePerson[], leaverId: string): SplitValue[] {
  const rest = people.filter((p) => p.id !== leaverId);
  const own = rest.map((p) => fromWeight(basis, p.weight));
  const total = own.reduce((sum, v) => sum + v, 0);
  if (basis === 'equal') {
    return rest.map((p, i) => ({ memberId: p.id, value: exitTakesShare(basis, people, leaverId) ? 1 : own[i]! }));
  }
  if (rest.length === 0) return [];
  // En proporción a lo que ya tiene cada uno; si nadie tenía parte, en partes iguales.
  const share = total === 0 ? rest.map(() => 1) : own;
  const sum = total === 0 ? rest.length : total;
  const parts = rest.map((p, i) => ({ id: p.id, value: Math.floor((share[i]! * WHOLE) / sum), remainder: (share[i]! * WHOLE) % sum }));
  // Los centésimos que faltan, a los de mayor resto; si empatan, por orden de id.
  let missing = WHOLE - parts.reduce((s, p) => s + p.value, 0);
  for (const part of [...parts].sort((a, b) => b.remainder - a.remainder || (a.id < b.id ? -1 : 1))) {
    if (missing === 0) break;
    part.value += 1;
    missing -= 1;
  }
  return parts.map((p) => ({ memberId: p.id, value: p.value }));
}
