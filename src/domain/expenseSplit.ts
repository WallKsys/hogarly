// El reparto de un gasto en plata, su visibilidad y a quién se propone. Lo calcula `api` y la app lo
// muestra como propuesta. Los imports llevan la extensión porque Deno también carga este archivo.
import { DomainError } from './errors.ts';
import type { Member } from './permissions.ts';
import { fromWeight, type SplitBasis } from './split.ts';

export type Scope = 'common' | 'partial' | 'personal';

/** En partes iguales 1 o 0; en porcentajes, centésimas (3333 = 33,33 %). */
export type Part = { memberId: string; value: number };

const WHOLE = 10_000;

/**
 * La plata de cada uno, en el orden de `parts` y solo los de valor mayor que 0. Suma exactamente
 * `amountMinor`; los centavos sobrantes van a quien tenga mayor resto y, si empatan, al de menor
 * id. Un monto negativo (reintegro) se reparte igual, con todas las partes negativas.
 */
export function splitMoney(amountMinor: number, basis: SplitBasis, parts: Part[]): { memberId: string; amountMinor: number }[] {
  const active = parts.filter((p) => p.value > 0);
  const sums = basis === 'equal' ? active.length > 0 : active.reduce((sum, p) => sum + p.value, 0) === WHOLE;
  if (!sums) throw new DomainError('rule', { reason: 'split_total' });
  return splitByWeights(amountMinor, active.map((p) => ({ memberId: p.memberId, weight: basis === 'equal' ? 1 : p.value })));
}

/**
 * Reparte `amountMinor` en proporción a pesos cualesquiera (por ejemplo, lo que ya tenía cada uno
 * cuando solo cambia el monto). Mismo redondeo que `splitMoney`; sin ningún peso, `split_total`.
 */
export function splitByWeights(amountMinor: number, weights: { memberId: string; weight: number }[]): { memberId: string; amountMinor: number }[] {
  const active = weights.filter((w) => w.weight > 0);
  if (active.length === 0) throw new DomainError('rule', { reason: 'split_total' });
  const big = active.map((w) => BigInt(w.weight));
  const total = big.reduce((sum, w) => sum + w, 0n);
  const abs = BigInt(Math.abs(amountMinor));
  const shares = active.map((w, i) => ({ memberId: w.memberId, base: (abs * big[i]!) / total, remainder: (abs * big[i]!) % total }));
  let missing = Number(abs - shares.reduce((sum, s) => sum + s.base, 0n));
  const sign = amountMinor < 0 ? -1 : 1;
  const extra = new Set<string>();
  for (const s of [...shares].sort((a, b) =>
    a.remainder === b.remainder ? (a.memberId < b.memberId ? -1 : 1) : a.remainder > b.remainder ? -1 : 1)) {
    if (missing === 0) break;
    extra.add(s.memberId);
    missing -= 1;
  }
  return shares.map((s) => ({ memberId: s.memberId, amountMinor: sign * (Number(s.base) + (extra.has(s.memberId) ? 1 : 0)) }));
}

/** Lo común lo ven todos; si corresponde a varios o a uno, es privado si alguno lo es. */
export function visibilityFor(scope: Scope, participants: { visibility: 'open' | 'private' }[]): 'open' | 'private' {
  if (scope === 'common') return 'open';
  return participants.some((p) => p.visibility === 'private') ? 'private' : 'open';
}

/** Lo que se eligió al cargar; lo común llega con la regla vigente del hogar. */
export type SplitChoice =
  | { scope: 'common'; basis: SplitBasis }
  | { scope: 'partial'; basis: SplitBasis; parts: Part[] }
  | { scope: 'personal'; memberId: string };

export type SplitPerson = { id: string; active: boolean; kind: Member['kind']; weight: number; visibility: 'open' | 'private' };

/** La parte de cada persona de una compra, con la visibilidad que le toca. */
export type SplitPlan = { scope: Scope; basis: SplitBasis; parts: Part[]; visibility: 'open' | 'private' };

/**
 * A quién corresponde el gasto: lo común usa el reparto del hogar; "algunas personas" y "personal", las
 * elegidas. Solo cuentan personas activas del hogar, sin repetir (nunca el fondo); si no, `split_invalid`.
 */
export function splitPlan(choice: SplitChoice, members: SplitPerson[]): SplitPlan {
  const invalid = () => new DomainError('rule', { reason: 'split_invalid' });
  const people = new Map(members.filter((m) => m.active && m.kind === 'person').map((m) => [m.id, m]));
  const basis = choice.scope === 'personal' ? 'equal' : choice.basis;
  const parts = choice.scope === 'common' ? [...people.values()].map((m) => ({ memberId: m.id, value: fromWeight(basis, m.weight) }))
    : choice.scope === 'personal' ? [{ memberId: choice.memberId, value: 1 }]
    : choice.parts;
  const chosen = choice.scope === 'common' ? parts.filter((p) => p.value > 0) : parts;
  if (new Set(chosen.map((p) => p.memberId)).size !== chosen.length || chosen.some((p) => !people.has(p.memberId))) throw invalid();
  if (basis === 'equal' && parts.some((p) => p.value > 1)) throw invalid();
  const visibility = visibilityFor(choice.scope, chosen.filter((p) => p.value > 0).map((p) => people.get(p.memberId)!));
  return { scope: choice.scope, basis, parts, visibility };
}

/**
 * El reparto propio que guardó un fijo, cuando alguien ya salió: en partes iguales quedan quienes siguen;
 * en porcentajes, su parte se reparte entre ellos en proporción. Si no queda nadie, el guardado.
 */
export function survivingParts(basis: SplitBasis, saved: { memberId: string; weight: number }[], activeIds: ReadonlySet<string>): Part[] {
  const active = saved.filter((s) => activeIds.has(s.memberId));
  if (active.length === saved.length || active.length === 0) return saved.map((s) => ({ memberId: s.memberId, value: fromWeight(basis, s.weight) }));
  if (basis === 'equal') return active.map((s) => ({ memberId: s.memberId, value: 1 }));
  const redistributed = splitByWeights(WHOLE, active.map((s) => ({ memberId: s.memberId, weight: fromWeight(basis, s.weight) })));
  return redistributed.map((r) => ({ memberId: r.memberId, value: r.amountMinor }));
}

type Proposal = {
  mode: 'household_rule' | 'assigned_to_member' | 'ask_always';
  /** Con `assigned_to_member`, `null` es "quien la usa". */
  assignedId: string | null;
  cardHolderId: string | null;
  creatorId: string;
  household: { basis: SplitBasis; members: { id: string; weight: number }[] };
};

/**
 * Quiénes participan según lo que propone el medio: la regla del hogar, una persona (fija o
 * "quien la usa": el titular de la tarjeta o, sin tarjeta, quien carga), o `null` si pregunta.
 */
export function proposeParticipants(input: Proposal): Part[] | null {
  const { basis, members } = input.household;
  if (input.mode === 'ask_always') return null;
  if (input.mode === 'household_rule') return members.map((m) => ({ memberId: m.id, value: fromWeight(basis, m.weight) }));
  const person = input.assignedId ?? input.cardHolderId ?? input.creatorId;
  return [{ memberId: person, value: basis === 'equal' ? 1 : WHOLE }];
}
