// Fijos: guardar, confirmar, saltear y sincronizar. Un fijo es la definición; cada período tiene su
// ocurrencia, que se confirma (se vuelve un gasto) o se saltea. `api` lee como quien llama: lo
// privado que no ve, no existe.
import type { z } from 'zod';
import type { contract } from '@/domain/api/index.ts';
import { addDays, sameRule, type DateRule } from '@/domain/dateRule.ts';
import { DomainError } from '@/domain/errors.ts';
import { canEditExpense } from '@/domain/permissions.ts';
import { occurrenceDate } from '@/domain/recurring.ts';
import type { Ctx } from '../db.ts';
import { rule } from './access.ts';
import { ensureCycleForDate } from './cycles.ts';
import { me } from './me.ts';
import { householdMembers } from './members.ts';
import { methodOf, planSplit } from './purchases.ts';
import { householdToday } from './statements.ts';

type Tx = Ctx['tx'];
type In<O extends keyof typeof contract> = z.output<(typeof contract)[O]['input']>;
type Out<O extends keyof typeof contract> = z.output<(typeof contract)[O]['output']>;

/** Un año y un día hacia adelante: más lejos, el inicio de un fijo no tiene sentido. */
const MAX_AHEAD_DAYS = 366;

type Existing = { version: number; scope: 'common' | 'partial' | 'personal'; createdBy: string; startsOn: string; dateRule: DateRule };

export async function saveRecurring(ctx: Ctx, input: In<'saveRecurring'>): Promise<Out<'saveRecurring'>> {
  const { tx } = ctx;
  const { householdId, memberId } = await me(tx);

  // Dos envíos a la vez con el mismo id esperan uno al otro: el segundo encuentra lo guardado.
  await tx`select pg_advisory_xact_lock(hashtextextended(${input.id}, 0))`;
  const [existing] = await tx<Existing[]>`
    select version, scope::text as scope, created_by_member_id as "createdBy", starts_on::text as "startsOn", date_rule as "dateRule"
      from public.recurring_expenses where id = ${input.id} for update`;
  if (input.version === undefined && existing) return { recurringId: input.id, version: existing.version };
  const all = await householdMembers(tx, householdId);
  if (input.version !== undefined) {
    if (!existing) throw new DomainError('not_found');
    const caller = all.find((m) => m.id === memberId)!;
    const author = all.find((m) => m.id === existing.createdBy);
    if (!author || !canEditExpense(caller, author, existing.scope)) throw new DomainError('no_permission');
    if (existing.version !== input.version) throw new DomainError('stale');
  }

  const today = await householdToday(ctx, householdId);
  if (existing === undefined || existing.startsOn !== input.startsOn) {
    const [current] = await tx<{ startsOn: string }[]>`
      select starts_on::text as "startsOn" from public.billing_cycles where id = ${await ensureCycleForDate(ctx, householdId, today)}`;
    if (input.startsOn < current!.startsOn || input.startsOn > addDays(today, MAX_AHEAD_DAYS)) throw rule('date_too_far');
  }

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
  if (method.payerId !== null && input.paidById !== undefined && input.paidById !== method.payerId) throw rule('payer_invalid');
  const paidById = method.payerId ?? input.paidById ?? memberId;
  if (!all.some((m) => m.id === paidById && m.active)) throw rule('payer_invalid');

  // Lo común sigue la regla vigente del hogar al confirmar; "algunas personas" y "personal" guardan la suya.
  const plan = await planSplit(tx, householdId, input.split);
  const own = plan.scope === 'common' ? [] : plan.parts.filter((p) => p.value > 0)
    .map((p) => ({ recurring_id: input.id, household_id: householdId, member_id: p.memberId, weight: plan.basis === 'percentage' ? p.value / 100 : 1 }));
  const basis = plan.scope === 'common' ? null : plan.basis;

  if (existing === undefined) {
    await tx`insert into public.recurring_expenses (id, household_id, concept, category_id, payment_method_id, card_id, paid_by_member_id,
               estimated_minor, date_rule, auto_confirm, split_basis, scope, visibility, starts_on, ends_on, created_by_member_id)
             values (${input.id}, ${householdId}, ${input.concept}, ${input.categoryId}, ${method.id}, ${input.cardId ?? null}, ${paidById},
               ${input.estimated}, ${tx.json(input.dateRule)}, ${input.autoConfirm}, ${basis}, ${plan.scope}, ${plan.visibility},
               ${input.startsOn}, ${input.endsOn ?? null}, ${memberId})`;
  } else {
    await tx`update public.recurring_expenses set concept = ${input.concept}, category_id = ${input.categoryId}, payment_method_id = ${method.id},
               card_id = ${input.cardId ?? null}, paid_by_member_id = ${paidById}, estimated_minor = ${input.estimated},
               date_rule = ${tx.json(input.dateRule)}, auto_confirm = ${input.autoConfirm}, split_basis = ${basis}, scope = ${plan.scope},
               visibility = ${plan.visibility}, starts_on = ${input.startsOn}, ends_on = ${input.endsOn ?? null}
             where id = ${input.id}`;
    await tx`delete from public.recurring_shares where recurring_id = ${input.id}`;
    await refreshPending(tx, input, sameRule(existing.dateRule, input.dateRule));
  }
  if (own.length > 0) await tx`insert into public.recurring_shares ${tx(own)}`;

  await ensureOccurrences(ctx, householdId);
  const [saved] = await tx<{ version: number }[]>`select version from public.recurring_expenses where id = ${input.id}`;
  return { recurringId: input.id, version: saved!.version };
}

/**
 * Lo pendiente sigue al fijo: toma la estimación nueva y, si cambió la regla, la fecha nueva; si esa
 * fecha queda fuera de lo que el fijo cubre (antes de su inicio o después de su fin), se saltea.
 */
async function refreshPending(tx: Tx, input: In<'saveRecurring'>, sameDates: boolean): Promise<void> {
  const pending = await tx<{ id: string; expectedOn: string; startsOn: string; endsOn: string }[]>`
    select o.id, o.expected_on::text as "expectedOn", c.starts_on::text as "startsOn", c.ends_on::text as "endsOn"
      from public.recurring_occurrences o join public.billing_cycles c on c.id = o.cycle_id
     where o.recurring_id = ${input.id} and o.status = 'pending'`;
  for (const o of pending) {
    const expectedOn = sameDates ? o.expectedOn : occurrenceDate(input.dateRule, { seq: 0, startsOn: o.startsOn, endsOn: o.endsOn });
    const outside = expectedOn < input.startsOn || (input.endsOn != null && expectedOn > input.endsOn);
    if (outside) await tx`update public.recurring_occurrences set status = 'skipped' where id = ${o.id}`;
    else await tx`update public.recurring_occurrences set expected_on = ${expectedOn}, estimated_minor = ${input.estimated} where id = ${o.id}`;
  }
}

/** Crea las ocurrencias que faltan hasta el período actual y confirma las automáticas (Tarea 5). */
export async function ensureOccurrences(_ctx: Ctx, _householdId: string): Promise<{ created: number; confirmed: number }> {
  return { created: 0, confirmed: 0 };
}

// Las demás operaciones se completan en las tareas siguientes de la entrega 3.
export const confirmOccurrence = (_ctx: Ctx, _input: unknown): never => { throw new DomainError('not_found'); };
export const skipOccurrence = (_ctx: Ctx, _input: unknown): never => { throw new DomainError('not_found'); };
export const syncRecurring = (_ctx: Ctx, _input: unknown): never => { throw new DomainError('not_found'); };
