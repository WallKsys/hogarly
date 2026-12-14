// Fijos: guardar, borrar, confirmar, saltear y sincronizar. Un fijo es la definición; cada período tiene su
// ocurrencia, que se confirma (se vuelve un gasto) o se saltea. `api` lee como quien llama: lo
// privado que no ve, no existe.
import type { z } from 'zod';
import type { contract } from '@/contract/index.ts';
import { sameRule, type DateRule } from '@/domain/dateRule.ts';
import { DomainError } from '@/domain/errors.ts';
import { survivingParts } from '@/domain/expenseSplit.ts';
import { canEditRecord } from '@/domain/permissions.ts';
import { payerFor } from '@/domain/purchase.ts';
import type { Cycle } from '@/domain/cycles.ts';
import { occurrenceDate, periodsDue, startAllowed } from '@/domain/recurring.ts';
import type { Ctx } from '../db.ts';
import { rule } from './access.ts';
import { ensureCycleForDate } from './cycles.ts';
import { me } from './me.ts';
import { createPurchase, methodOf, planSplit, savedResult } from './purchases.ts';
import { checkCurrency, householdMembers, householdToday } from './shared.ts';

type Tx = Ctx['tx'];
type In<O extends keyof typeof contract> = z.output<(typeof contract)[O]['input']>;
type Out<O extends keyof typeof contract> = z.output<(typeof contract)[O]['output']>;

type Existing = {
  version: number; scope: 'common' | 'partial' | 'personal'; createdBy: string; startsOn: string; dateRule: DateRule; deleted: boolean;
};

export async function saveRecurring(ctx: Ctx, input: In<'saveRecurring'>): Promise<Out<'saveRecurring'>> {
  const { tx } = ctx;
  const { householdId, memberId } = await me(tx);

  // Dos envíos a la vez con el mismo id esperan uno al otro: el segundo encuentra lo guardado.
  await tx`select pg_advisory_xact_lock(hashtextextended(${input.id}, 0))`;
  const [existing] = await tx<Existing[]>`
    select version, scope::text as scope, created_by_member_id as "createdBy", starts_on::text as "startsOn", date_rule as "dateRule",
           deleted_at is not null as deleted
      from public.recurring_expenses where id = ${input.id} for update`;
  if (input.version === undefined && existing) return { recurringId: input.id, version: existing.version };
  checkCurrency(input.currencyCode);
  const all = await householdMembers(tx, householdId);
  if (input.version !== undefined) {
    if (!existing || existing.deleted) throw new DomainError('not_found');
    if (!canEditRecord(all, memberId, existing.createdBy, existing.scope)) throw new DomainError('no_permission');
    if (existing.version !== input.version) throw new DomainError('stale');
  }

  const today = await householdToday(ctx, householdId);
  if (existing === undefined || existing.startsOn !== input.startsOn) {
    const [current] = await tx<{ startsOn: string }[]>`
      select starts_on::text as "startsOn" from public.billing_cycles where id = ${await ensureCycleForDate(ctx, householdId, today)}`;
    if (!startAllowed(input.startsOn, { currentStartsOn: current!.startsOn, today })) throw rule('date_too_far');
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
  const paidById = payerFor({ methodPayerId: method.payerId, chosenId: input.paidById, callerId: memberId, members: all });

  // Lo común sigue la regla vigente del hogar al confirmar; "algunas personas" y "personal" guardan la suya.
  const plan = await planSplit(tx, householdId, input.split);
  const own = plan.scope === 'common' ? [] : plan.parts.filter((p) => p.value > 0)
    .map((p) => ({ recurring_id: input.id, household_id: householdId, member_id: p.memberId, weight: plan.basis === 'percentage' ? p.value / 100 : 1 }));
  const basis = plan.scope === 'common' ? null : plan.basis;

  if (existing === undefined) {
    await tx`insert into public.recurring_expenses (id, household_id, concept, category_id, payment_method_id, card_id, paid_by_member_id,
               estimated_minor, date_rule, auto_confirm, split_basis, scope, visibility, starts_on, ends_on, created_by_member_id, currency_code)
             values (${input.id}, ${householdId}, ${input.concept}, ${input.categoryId}, ${method.id}, ${input.cardId ?? null}, ${paidById},
               ${input.estimated}, ${tx.json(input.dateRule)}, ${input.autoConfirm}, ${basis}, ${plan.scope}, ${plan.visibility},
               ${input.startsOn}, ${input.endsOn ?? null}, ${memberId}, ${input.currencyCode ?? null})`;
  } else {
    await tx`update public.recurring_expenses set concept = ${input.concept}, category_id = ${input.categoryId}, payment_method_id = ${method.id},
               card_id = ${input.cardId ?? null}, paid_by_member_id = ${paidById}, estimated_minor = ${input.estimated},
               date_rule = ${tx.json(input.dateRule)}, auto_confirm = ${input.autoConfirm}, split_basis = ${basis}, scope = ${plan.scope},
               visibility = ${plan.visibility}, starts_on = ${input.startsOn}, ends_on = ${input.endsOn ?? null},
               currency_code = coalesce(${input.currencyCode ?? null}, currency_code)
             where id = ${input.id}`;
    await tx`delete from public.recurring_shares where recurring_id = ${input.id}`;
    await refreshPending(tx, input, sameRule(existing.dateRule, input.dateRule), today);
  }
  if (own.length > 0) await tx`insert into public.recurring_shares ${tx(own)}`;

  await ensureOccurrences(ctx, householdId);
  const [saved] = await tx<{ version: number }[]>`select version from public.recurring_expenses where id = ${input.id}`;
  return { recurringId: input.id, version: saved!.version };
}

export async function deleteRecurring(ctx: Ctx, input: In<'deleteRecurring'>): Promise<null> {
  const { tx } = ctx;
  const { householdId, memberId } = await me(tx);
  await tx`select pg_advisory_xact_lock(hashtextextended(${input.id}, 0))`;
  // `no key`: una sincronización que está creando su ocurrencia no queda trabada contra este borrado.
  const [existing] = await tx<Pick<Existing, 'version' | 'scope' | 'createdBy' | 'deleted'>[]>`
    select version, scope::text as scope, created_by_member_id as "createdBy", deleted_at is not null as deleted
      from public.recurring_expenses where id = ${input.id} for no key update`;
  if (!existing) throw new DomainError('not_found');
  if (existing.deleted) return null;
  const all = await householdMembers(tx, householdId);
  if (!canEditRecord(all, memberId, existing.createdBy, existing.scope)) throw new DomainError('no_permission');
  if (existing.version !== input.version) throw new DomainError('stale');

  // Con el mismo candado que sincronizar: la que esté creando ocurrencias termina antes, o ya no lo ve.
  await lockRecurring(tx, householdId);
  await tx`update public.recurring_occurrences set status = 'skipped' where recurring_id = ${input.id} and status = 'pending'`;
  await tx`update public.recurring_expenses set deleted_at = ${ctx.now}, deleted_by_member_id = ${memberId} where id = ${input.id}`;
  return null;
}

/**
 * Lo pendiente del período en curso en adelante sigue al fijo: toma la estimación nueva y, si cambió
 * la regla, la fecha nueva; si esa fecha queda fuera de lo que el fijo cubre (antes de su inicio o
 * después de su fin), se saltea. Lo de períodos que ya terminaron queda como estaba.
 */
async function refreshPending(tx: Tx, input: In<'saveRecurring'>, sameDates: boolean, today: string): Promise<void> {
  const pending = await tx<{ id: string; expectedOn: string; startsOn: string; endsOn: string }[]>`
    select o.id, o.expected_on::text as "expectedOn", c.starts_on::text as "startsOn", c.ends_on::text as "endsOn"
      from public.recurring_occurrences o join public.billing_cycles c on c.id = o.cycle_id
     where o.recurring_id = ${input.id} and o.status = 'pending' and c.ends_on >= ${today}`;
  for (const o of pending) {
    const expectedOn = sameDates ? o.expectedOn : occurrenceDate(input.dateRule, { seq: 0, startsOn: o.startsOn, endsOn: o.endsOn });
    const outside = expectedOn < input.startsOn || (input.endsOn != null && expectedOn > input.endsOn);
    if (outside) await tx`update public.recurring_occurrences set status = 'skipped' where id = ${o.id}`;
    else {
      await tx`
        update public.recurring_occurrences set expected_on = ${expectedOn}, estimated_minor = ${input.estimated},
               currency_code = (select r.currency_code from public.recurring_expenses r where r.id = ${input.id})
         where id = ${o.id}`;
    }
  }
}

type OccurrenceRow = {
  id: string; recurringId: string; status: 'pending' | 'confirmed' | 'skipped'; expectedOn: string; estimated: number;
  concept: string; categoryId: string; methodId: string; cardId: string | null; paidById: string; scope: 'common' | 'partial' | 'personal';
  currency: string;
  basis: 'equal' | 'percentage' | null; createdBy: string; autoConfirm: boolean;
};

/** La ocurrencia con su fijo, bloqueada, como la ve quien llama (lo privado ajeno no existe). */
async function openOccurrence(tx: Tx, occurrenceId: string): Promise<OccurrenceRow> {
  const [row] = await tx<OccurrenceRow[]>`
    select o.id, o.recurring_id as "recurringId", o.status::text as status, o.expected_on::text as "expectedOn",
           o.estimated_minor::float8 as estimated, r.concept, r.category_id as "categoryId", r.payment_method_id as "methodId",
           r.card_id as "cardId", r.paid_by_member_id as "paidById", r.scope::text as scope, r.split_basis::text as basis,
           r.created_by_member_id as "createdBy", r.auto_confirm as "autoConfirm", r.currency_code::text as currency
      from public.recurring_occurrences o join public.recurring_expenses r on r.id = o.recurring_id
     where o.id = ${occurrenceId} for update of o`;
  if (!row) throw new DomainError('not_found');
  return row;
}

/** A quién corresponde el gasto de un fijo: el reparto vigente del hogar, o el que el fijo guardó (`survivingParts`). */
async function splitOf(tx: Tx, householdId: string, occurrence: OccurrenceRow): Promise<In<'createPurchase'>['split']> {
  if (occurrence.scope === 'common') return { scope: 'common' };
  const shares = await tx<{ memberId: string; weight: number }[]>`
    select member_id as "memberId", weight::float8 as weight from public.recurring_shares
     where recurring_id = ${occurrence.recurringId} order by member_id`;
  if (occurrence.scope === 'personal') return { scope: 'personal', memberId: shares[0]!.memberId };
  const basis = occurrence.basis!;
  const all = await householdMembers(tx, householdId);
  const activeIds = new Set(all.filter((m) => m.active && m.kind === 'person').map((m) => m.id));
  return { scope: 'partial', basis, parts: survivingParts(basis, shares, activeIds) };
}

/**
 * Convierte la ocurrencia en un gasto de una cuota con su mismo id (reconfirmar devuelve lo ya creado).
 * Manual: `quien llama` debe poder editar el fijo. Automática: la pidió quien armó el fijo.
 */
export async function confirmOne(
  ctx: Ctx, occurrenceId: string,
  { amount, updateEstimate, currencyCode }: { amount?: number | undefined; updateEstimate?: boolean | undefined; currencyCode?: string | undefined },
  { auto }: { auto: boolean },
): Promise<Out<'confirmOccurrence'>> {
  const { tx } = ctx;
  const { householdId, memberId } = await me(tx);
  await tx`select pg_advisory_xact_lock(hashtextextended(${occurrenceId}, 0))`;
  const occurrence = await openOccurrence(tx, occurrenceId);
  if (occurrence.status === 'confirmed') return (await savedResult(tx, occurrenceId))!;
  if (occurrence.status === 'skipped') throw rule('occurrence_done');
  if (!auto) await mustEditRecurring(tx, householdId, memberId, occurrence);
  // Otra moneda vale solo para esta vez: la estimación del fijo está en la suya.
  const currency = currencyCode ?? occurrence.currency;
  if (updateEstimate === true && currency !== occurrence.currency) throw new DomainError('bad_input');

  const today = await householdToday(ctx, householdId);
  const minor = amount ?? occurrence.estimated;
  const done = await createPurchase(ctx, {
    id: occurrenceId, purchasedOn: occurrence.expectedOn <= today ? occurrence.expectedOn : today, methodId: occurrence.methodId,
    cardId: occurrence.cardId, categoryId: occurrence.categoryId, concept: occurrence.concept, paidById: occurrence.paidById,
    amount: { kind: 'total', minor }, currencyCode: currency, split: await splitOf(tx, householdId, occurrence),
  });
  const [created] = await tx<{ id: string }[]>`select id from public.transactions where purchase_id = ${occurrenceId} limit 1`;
  await tx`update public.recurring_occurrences set status = 'confirmed', transaction_id = ${created!.id} where id = ${occurrenceId}`;
  if (updateEstimate === true && amount !== undefined) {
    await tx`update public.recurring_expenses set estimated_minor = ${amount} where id = ${occurrence.recurringId}`;
  }
  return done;
}

async function mustEditRecurring(tx: Tx, householdId: string, memberId: string, occurrence: OccurrenceRow): Promise<void> {
  const all = await householdMembers(tx, householdId);
  if (!canEditRecord(all, memberId, occurrence.createdBy, occurrence.scope)) throw new DomainError('no_permission');
}

export function confirmOccurrence(ctx: Ctx, input: In<'confirmOccurrence'>): Promise<Out<'confirmOccurrence'>> {
  return confirmOne(ctx, input.occurrenceId, input, { auto: false });
}

export async function skipOccurrence(ctx: Ctx, input: In<'skipOccurrence'>): Promise<null> {
  const { tx } = ctx;
  const { householdId, memberId } = await me(tx);
  const occurrence = await openOccurrence(tx, input.occurrenceId);
  if (occurrence.status === 'skipped') return null;
  if (occurrence.status === 'confirmed') throw rule('occurrence_done');
  await mustEditRecurring(tx, householdId, memberId, occurrence);
  await tx`update public.recurring_occurrences set status = 'skipped' where id = ${input.occurrenceId}`;
  return null;
}

/** El candado de las ocurrencias del hogar: crearlas y borrar un fijo no se cruzan. */
async function lockRecurring(tx: Tx, householdId: string): Promise<void> {
  await tx`select pg_advisory_xact_lock(hashtextextended(${`recurring:${householdId}`}, 0))`;
}

/**
 * Crea la ocurrencia de cada fijo en cada período que ya empezó y todavía no la tiene, y confirma las
 * automáticas cuya fecha ya llegó. Sin tarea diaria: lo llaman guardar un fijo y `syncRecurring`. Con
 * el hogar bloqueado, dos celulares a la vez no duplican (y `unique (recurring_id, cycle_id)` lo asegura).
 * Solo ve y procesa lo que quien llama puede ver; una automática que falla queda pendiente.
 */
export async function ensureOccurrences(ctx: Ctx, householdId: string): Promise<{ created: number; confirmed: number }> {
  const { tx } = ctx;
  await lockRecurring(tx, householdId);
  const today = await householdToday(ctx, householdId);
  await ensureCycleForDate(ctx, householdId, today);
  const cycles = await tx<(Cycle & { id: string })[]>`
    select id, seq, starts_on::text as "startsOn", ends_on::text as "endsOn" from public.billing_cycles
     where household_id = ${householdId} and starts_on <= ${today} order by seq`;
  const fijos = await tx<{ id: string; dateRule: DateRule; startsOn: string; endsOn: string | null; estimated: number }[]>`
    select id, date_rule as "dateRule", starts_on::text as "startsOn", ends_on::text as "endsOn", estimated_minor::float8 as estimated
      from public.recurring_expenses where household_id = ${householdId} and deleted_at is null`;
  let created = 0;
  for (const fijo of fijos) {
    for (const { cycle, expectedOn } of periodsDue({ rule: fijo.dateRule, cycles, startsOn: fijo.startsOn, endsOn: fijo.endsOn, today })) {
      const made = await tx`
        insert into public.recurring_occurrences (household_id, recurring_id, cycle_id, expected_on, estimated_minor)
        values (${householdId}, ${fijo.id}, ${cycle.id}, ${expectedOn}, ${fijo.estimated})
        on conflict (recurring_id, cycle_id) do nothing returning id`;
      created += made.length;
    }
  }

  let confirmed = 0;
  const due = await tx<{ id: string }[]>`
    select o.id from public.recurring_occurrences o join public.recurring_expenses r on r.id = o.recurring_id
     where o.household_id = ${householdId} and o.status = 'pending' and r.auto_confirm and r.deleted_at is null
       and o.expected_on <= ${today}
     order by o.expected_on, o.id`;
  for (const { id } of due) {
    try {
      await tx.savepoint((sp) => confirmOne({ ...ctx, tx: sp }, id, {}, { auto: true }));
      confirmed += 1;
    } catch {
      // Queda pendiente: se ve y se confirma a mano, donde el motivo se muestra.
    }
  }
  return { created, confirmed };
}

export async function syncRecurring(ctx: Ctx, _input: In<'syncRecurring'>): Promise<Out<'syncRecurring'>> {
  const { householdId } = await me(ctx.tx);
  return ensureOccurrences(ctx, householdId);
}
