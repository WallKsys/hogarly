// Compras: crear, editar, borrar y mover de resumen. Las reglas (monto, cuotas, reparto,
// visibilidad) salen de src/domain; acá se valida contra los datos del hogar, se ubica cada cuota
// en su período (y su resumen) y se escribe en una sola transacción. Un reintento con el mismo id
// devuelve lo ya guardado, sin duplicar.
import type { z } from 'zod';
import type { contract } from '@/domain/api/index.ts';
import type { LocalDate } from '@/domain/dateRule.ts';
import { DomainError } from '@/domain/errors.ts';
import { splitMoney, visibilityFor, type Part, type Scope } from '@/domain/expenseSplit.ts';
import { installmentAmounts, installmentNumbers, installmentSeq } from '@/domain/purchase.ts';
import { fromWeight, type SplitBasis } from '@/domain/split.ts';
import type { AnyDateRule } from '@/domain/dateRule.ts';
import type { Ctx } from '../db.ts';
import { rule } from './access.ts';
import { ensureCycleForDate, ensureCycleForSeq } from './cycles.ts';
import { me } from './me.ts';
import { householdMembers } from './members.ts';
import { ensureStatement, ensureStatementForSeq, householdToday } from './statements.ts';

type Tx = Ctx['tx'];
type In<O extends keyof typeof contract> = z.output<(typeof contract)[O]['input']>;
type Out<O extends keyof typeof contract> = z.output<(typeof contract)[O]['output']>;
type Split = In<'createPurchase'>['split'];

type Method = {
  id: string; payerId: string | null; installments: boolean; closing: AnyDateRule | null; archived: boolean;
};

/** La parte de cada persona de una compra, con la visibilidad que le toca. */
export type Plan = { scope: Scope; basis: SplitBasis; parts: Part[]; visibility: 'open' | 'private' };

/**
 * A quién corresponde el gasto: lo común usa el reparto del hogar; "algunas personas" y "personal",
 * las personas elegidas. Solo cuentan personas activas del hogar, sin repetir (nunca el fondo).
 */
export async function planSplit(tx: Tx, householdId: string, split: Split): Promise<Plan> {
  const all = await householdMembers(tx, householdId);
  const people = new Map(all.filter((m) => m.active && m.kind === 'person').map((m) => [m.id, m]));
  const visibilities = new Map((await tx<{ id: string; visibility: 'open' | 'private' }[]>`
    select id, visibility::text as visibility from public.household_members where household_id = ${householdId}`).map((v) => [v.id, v.visibility]));

  let basis: SplitBasis;
  let parts: Part[];
  if (split.scope === 'common') {
    const [home] = await tx<{ split_basis: SplitBasis }[]>`select split_basis from public.households where id = ${householdId}`;
    basis = home!.split_basis;
    parts = [...people.values()].map((m) => ({ memberId: m.id, value: fromWeight(basis, m.weight) }));
  } else if (split.scope === 'personal') {
    basis = 'equal';
    parts = [{ memberId: split.memberId, value: 1 }];
  } else {
    basis = split.basis;
    parts = split.parts;
  }
  const chosen = split.scope === 'common' ? parts.filter((p) => p.value > 0) : parts;
  if (new Set(chosen.map((p) => p.memberId)).size !== chosen.length || chosen.some((p) => !people.has(p.memberId))) {
    throw rule('split_invalid');
  }
  if (basis === 'equal' && parts.some((p) => p.value > 1)) throw rule('split_invalid');
  const visibility = visibilityFor(split.scope, chosen.filter((p) => p.value > 0).map((p) => ({ visibility: visibilities.get(p.memberId)! })));
  return { scope: split.scope, basis, parts, visibility };
}

async function methodOf(tx: Tx, householdId: string, id: string): Promise<Method> {
  const [row] = await tx<Method[]>`
    select id, payer_member_id as "payerId", allows_installments as installments, closing_rule as closing, archived_at is not null as archived
      from public.payment_methods where id = ${id} and household_id = ${householdId}`;
  if (!row) throw new DomainError('not_found');
  return row;
}

/** Lo ya guardado de una compra (un reintento): sin escribir nada. */
async function savedResult(tx: Tx, purchaseId: string): Promise<Out<'createPurchase'> | null> {
  const [saved] = await tx<{ version: number; startsOn: LocalDate; endsOn: LocalDate }[]>`
    select p.version, c.starts_on::text as "startsOn", c.ends_on::text as "endsOn"
      from public.purchases p
      join public.transactions t on t.purchase_id = p.id and t.installment_number = p.first_installment
      join public.billing_cycles c on c.id = t.cycle_id
     where p.id = ${purchaseId}`;
  return saved ? { purchaseId, version: saved.version, countsIn: { startsOn: saved.startsOn, endsOn: saved.endsOn } } : null;
}

/** El período (y el resumen, si el medio los tiene) de cada cuota, por orden. */
export async function placeInstallments(
  ctx: Ctx, householdId: string, method: Pick<Method, 'id' | 'closing'>,
  { purchasedOn, first, numbers, shifted }: { purchasedOn: LocalDate; first: number; numbers: number[]; shifted: boolean },
): Promise<{ number: number; cycleId: string; statementId: string | null }[]> {
  const { tx } = ctx;
  if (method.closing !== null) {
    const start = await ensureStatement(ctx, householdId, method.id, purchasedOn);
    const [startCycle] = await tx<{ seq: number }[]>`select c.seq from public.card_statements s join public.billing_cycles c on c.id = s.cycle_id where s.id = ${start}`;
    const firstSeq = startCycle!.seq + (shifted ? 1 : 0);
    const placed = [];
    for (const number of numbers) {
      const statement = await ensureStatementForSeq(ctx, householdId, method.id, installmentSeq(firstSeq, first, number));
      placed.push({ number, cycleId: statement.cycleId, statementId: statement.id });
    }
    return placed;
  }
  const firstCycle = await ensureCycleForDate(ctx, householdId, purchasedOn);
  const [cycle] = await tx<{ seq: number }[]>`select seq from public.billing_cycles where id = ${firstCycle}`;
  const placed = [];
  for (const number of numbers) {
    placed.push({ number, cycleId: number === numbers[0] ? firstCycle : await ensureCycleForSeq(ctx, householdId, installmentSeq(cycle!.seq, first, number)), statementId: null });
  }
  return placed;
}

export async function createPurchase(ctx: Ctx, input: In<'createPurchase'>): Promise<Out<'createPurchase'>> {
  const { tx } = ctx;
  const caller = await me(tx);
  const { householdId, memberId } = caller;

  // Un reintento (se perdió la respuesta): lo que ya se guardó, tal cual.
  const saved = await savedResult(tx, input.id);
  if (saved) return saved;

  const today = await householdToday(ctx, householdId);
  if (input.purchasedOn > today) throw rule('future_date');

  const method = await methodOf(tx, householdId, input.methodId);
  if (method.archived) throw rule('archived');
  const [category] = await tx<{ archived: boolean }[]>`
    select archived_at is not null as archived from public.categories where id = ${input.categoryId} and household_id = ${householdId}`;
  if (!category) throw new DomainError('not_found');
  if (category.archived) throw rule('archived');
  if (input.cardId) {
    const [card] = await tx<{ archived: boolean }[]>`
      select archived_at is not null as archived from public.payment_cards where id = ${input.cardId} and payment_method_id = ${method.id}`;
    if (!card) throw new DomainError('not_found');
    if (card.archived) throw rule('archived');
  }

  const count = input.installments?.count ?? 1;
  const first = input.installments?.first ?? 1;
  if (count > 1 && !method.installments) throw rule('installments_not_allowed');

  const all = await householdMembers(tx, householdId);
  if (method.payerId !== null && input.paidById !== undefined && input.paidById !== method.payerId) throw rule('payer_invalid');
  const paidById = method.payerId ?? input.paidById ?? memberId;
  if (!all.some((m) => m.id === paidById && m.active)) throw rule('payer_invalid');

  const plan = await planSplit(tx, householdId, input.split);
  const numbers = installmentNumbers(count, first);
  const amounts = installmentAmounts(input.amount, count);
  const placed = await placeInstallments(ctx, householdId, method, {
    purchasedOn: input.purchasedOn, first, numbers, shifted: input.shiftStatement === true,
  });
  // Antes de escribir: que el reparto sume en cada cuota (si no, split_total y no se escribe nada).
  const shares = numbers.map((n) => splitMoney(amounts[n - 1]!, plan.basis, plan.parts));

  await tx`insert into public.purchases (id, household_id, payment_method_id, purchased_on, first_installment, installment_count,
                                          statement_shift, created_by_member_id)
           values (${input.id}, ${householdId}, ${method.id}, ${input.purchasedOn}, ${first}, ${count},
                   ${input.shiftStatement ? 1 : 0}, ${memberId})`;
  const concept = input.concept?.length ? input.concept : null;
  await tx`
    insert into public.transactions ${tx(placed.map((p) => ({
      household_id: householdId, purchase_id: input.id, cycle_id: p.cycleId, statement_id: p.statementId,
      category_id: input.categoryId, payment_method_id: method.id, card_id: input.cardId ?? null, paid_by_member_id: paidById,
      concept, purchased_on: input.purchasedOn, amount_minor: amounts[p.number - 1]!, installment_number: p.number,
      installment_count: count, scope: plan.scope, visibility: plan.visibility, created_by_member_id: memberId,
    })))}`;
  // Sin `returning`: la política de lectura de un gasto privado no ve la fila de la misma sentencia.
  const created = await tx<{ id: string; number: number }[]>`
    select id, installment_number as number from public.transactions where purchase_id = ${input.id}`;
  const byNumber = new Map(created.map((c) => [c.number, c.id]));
  await tx`insert into public.transaction_shares ${tx(numbers.flatMap((n, i) => shares[i]!.map((s) => ({
    transaction_id: byNumber.get(n)!, household_id: householdId, member_id: s.memberId, amount_minor: s.amountMinor,
  }))))}`;
  return (await savedResult(tx, input.id))!;
}

const pending = (): never => { throw new DomainError('bad_input'); };
export const updatePurchase = (_ctx: Ctx, _input: unknown): Promise<never> => Promise.resolve(pending());
export const deletePurchase = (_ctx: Ctx, _input: unknown): Promise<never> => Promise.resolve(pending());
export const moveToNextStatement = (_ctx: Ctx, _input: unknown): Promise<never> => Promise.resolve(pending());
