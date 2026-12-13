// Resúmenes: se crean a demanda (uno por período, en orden), se confirman y se corrigen. Las
// fechas salen de src/domain/statement.ts. Orden de bloqueo: el hogar, el medio y sus resúmenes.
import type { z } from 'zod';
import type { contract } from '@/domain/api/index.ts';
import { addDays, sameRule, todayIn, type AnyDateRule, type LocalDate } from '@/domain/dateRule.ts';
import { DomainError } from '@/domain/errors.ts';
import { installmentSeq } from '@/domain/purchase.ts';
import {
  firstDue, redateStatements, statementsToDate, statementsToSeq, type PlacedStatement, type SavedStatement,
} from '@/domain/statement.ts';
import type { Ctx } from '../db.ts';
import { membersOf, methodOf, mustManage, rule, type MethodRow } from './access.ts';
import { ensureCycleForDate, ensureCycleForSeq } from './cycles.ts';
import { me } from './me.ts';

type Tx = Ctx['tx'];
type In<O extends keyof typeof contract> = z.output<(typeof contract)[O]['input']>;
type Out<O extends keyof typeof contract> = z.output<(typeof contract)[O]['output']>;

/** Cuántos tiene que haber por vencer, para confirmarlos o corregirlos. */
const UPCOMING = 3;

export async function householdToday({ tx, now }: Ctx, householdId: string): Promise<LocalDate> {
  const [home] = await tx<{ time_zone: string }[]>`select time_zone from public.households where id = ${householdId}`;
  return todayIn(home!.time_zone, now);
}

const saved = (tx: Tx, methodId: string) => tx<SavedStatement[]>`
  select s.id, c.seq, s.closes_on::text as "closesOn", s.due_on::text as "dueOn", s.status = 'confirmed' as confirmed
    from public.card_statements s join public.billing_cycles c on c.id = s.cycle_id
   where s.payment_method_id = ${methodId} order by c.seq`;

async function edges(tx: Tx, methodId: string): Promise<{ first: PlacedStatement; last: PlacedStatement } | null> {
  const all = await saved(tx, methodId);
  return all.length === 0 ? null : { first: all[0]!, last: all.at(-1)! };
}

/** Las reglas del medio, si tiene resúmenes: si no, no hay nada que crear. */
function rules(method: { closing: AnyDateRule | null; due: AnyDateRule | null }): { closing: AnyDateRule; due: AnyDateRule } {
  if (method.closing === null || method.due === null) throw rule('integrity');
  return { closing: method.closing, due: method.due };
}

async function missingTo(tx: Tx, method: { id: string; closing: AnyDateRule | null; due: AnyDateRule | null }, date: LocalDate) {
  const { closing, due } = rules(method);
  const known = await edges(tx, method.id);
  if (!known) throw rule('integrity');
  return statementsToDate(closing, due, known, date);
}

async function missingToSeq(tx: Tx, method: { id: string; closing: AnyDateRule | null; due: AnyDateRule | null }, seq: number) {
  const known = await edges(tx, method.id);
  if (!known) throw rule('integrity');
  if (known.first.seq <= seq && seq <= known.last.seq) return [];
  const { closing, due } = rules(method);
  return statementsToSeq(closing, due, known, seq);
}

/**
 * Crea los resúmenes que falten (los que calcula `missing`), cada uno en su período. Lo que ya
 * existe se lee sin esperar; para crear se bloquea el hogar y el medio, y se vuelve a mirar.
 */
async function createMissing(
  ctx: Ctx, householdId: string, methodId: string, missing: (method: MethodRow) => Promise<PlacedStatement[]>,
): Promise<void> {
  const { tx } = ctx;
  if ((await missing(await methodOf(tx, householdId, methodId, { lock: false }))).length === 0) return;
  await tx`select 1 from public.households where id = ${householdId} for update`;
  const method = await methodOf(tx, householdId, methodId, { lock: true });
  for (const s of await missing(method)) {
    const cycleId = await ensureCycleForSeq(ctx, householdId, s.seq);
    await tx`insert into public.card_statements (household_id, payment_method_id, cycle_id, closes_on, due_on)
             values (${householdId}, ${methodId}, ${cycleId}, ${s.closesOn}, ${s.dueOn})`;
  }
}

/** Un resumen y el período donde cuenta. */
export type PlacedStatementRow = { id: string; cycleId: string; seq: number };

/** El primer resumen de un medio que cierra ese día o después (el de un consumo). */
export async function ensureStatement(ctx: Ctx, householdId: string, methodId: string, date: LocalDate): Promise<string> {
  const { tx } = ctx;
  await createMissing(ctx, householdId, methodId, (method) => missingTo(tx, method, date));
  const [found] = await tx<{ id: string }[]>`select id from public.card_statements
                                             where payment_method_id = ${methodId} and closes_on >= ${date}::date
                                             order by closes_on limit 1`;
  return found!.id;
}

/** El resumen del período número `seq` (el de la cuota k de una compra: el primero más k). */
export async function ensureStatementForSeq(ctx: Ctx, householdId: string, methodId: string, seq: number): Promise<PlacedStatementRow> {
  const { tx } = ctx;
  await createMissing(ctx, householdId, methodId, (method) => missingToSeq(tx, method, seq));
  const [found] = await tx<PlacedStatementRow[]>`
    select s.id, s.cycle_id as "cycleId", c.seq from public.card_statements s join public.billing_cycles c on c.id = s.cycle_id
     where s.payment_method_id = ${methodId} and c.seq = ${seq}`;
  return found!;
}

/** Vuelve a fechar los estimados que siguen al último confirmado (el medio ya está bloqueado). */
async function redate(ctx: Ctx, householdId: string, methodId: string, closing: AnyDateRule, due: AnyDateRule): Promise<void> {
  const { tx } = ctx;
  const changes = redateStatements(closing, due, await householdToday(ctx, householdId), await saved(tx, methodId));
  if (changes.length === 0) return;
  // Se corren lejos primero: una fecha nueva puede ser la vieja de otro (un cierre por medio).
  await tx`update public.card_statements set closes_on = closes_on + 100000, due_on = due_on + 100000
            where id = any(${changes.map((c) => c.id)}::uuid[])`;
  for (const c of changes) {
    await tx`update public.card_statements set closes_on = ${c.closesOn}, due_on = ${c.dueOn} where id = ${c.id}`;
  }
}

type Rules = { closing: AnyDateRule | null; due: AnyDateRule | null };

/**
 * Lo que pasa con los resúmenes al guardar un medio (bloqueado): sin cierre se borran los
 * estimados sin consumos; el primero va en el período elegido; con reglas nuevas se vuelven a fechar.
 */
export async function statementsAfterSave(
  ctx: Ctx, householdId: string, methodId: string, before: Rules | null,
  after: Rules & { firstClosesOn: LocalDate | null; firstCycleOffset: number | null },
): Promise<void> {
  const { tx } = ctx;
  if (after.closing === null || after.due === null) {
    await tx`delete from public.card_statements s
              where s.payment_method_id = ${methodId} and s.status = 'estimated'
                and not private.statement_has_transactions(s.id)`;
    return;
  }
  const [any] = await tx`select 1 from public.card_statements where payment_method_id = ${methodId} limit 1`;
  if (!any) {
    const { firstClosesOn, firstCycleOffset } = after;
    if (firstClosesOn === null || firstCycleOffset === null) throw rule('first_closing_missing');
    const closingCycle = await ensureCycleForDate(ctx, householdId, firstClosesOn);
    const [closingRow] = await tx<{ seq: number }[]>`select seq from public.billing_cycles where id = ${closingCycle}`;
    const cycleId = await ensureCycleForSeq(ctx, householdId, closingRow!.seq + firstCycleOffset);
    await tx`insert into public.card_statements (household_id, payment_method_id, cycle_id, closes_on, due_on)
             values (${householdId}, ${methodId}, ${cycleId}, ${firstClosesOn}, ${firstDue(after.due, firstClosesOn)})`;
  } else if (!before || !sameRule(before.closing, after.closing) || !sameRule(before.due, after.due)) {
    await redate(ctx, householdId, methodId, after.closing, after.due);
  }
}

export async function prepareStatements(ctx: Ctx, input: In<'prepareStatements'>): Promise<null> {
  const { tx } = ctx;
  const caller = await me(tx);
  const method = await methodOf(tx, caller.householdId, input.methodId, { lock: false });
  mustManage(method.payerId, await membersOf(tx, caller));
  const today = await householdToday(ctx, caller.householdId);
  const upcoming = async () =>
    (await tx<{ n: number }[]>`select count(*)::int as n from public.card_statements
                               where payment_method_id = ${method.id} and due_on >= ${today}::date`)[0]!.n;
  if (await upcoming() >= UPCOMING) return null;
  // Hay que crear: con el hogar bloqueado se vuelve a mirar quién puede y cuántos hay.
  await tx`select 1 from public.households where id = ${caller.householdId} for update`;
  const locked = await methodOf(tx, caller.householdId, method.id, { lock: true });
  mustManage(locked.payerId, await membersOf(tx, await me(tx)));
  rules(locked);
  while (await upcoming() < UPCOMING) {
    const [row] = await tx<{ last: string | null }[]>`
      select max(closes_on)::text as last from public.card_statements where payment_method_id = ${method.id}`;
    if (!row?.last) throw rule('integrity');
    await ensureStatement(ctx, caller.householdId, method.id, addDays(row.last, 1));
  }
  return null;
}

type StatementRow = { id: string; methodId: string; seq: number; closesOn: LocalDate; version: number };

async function statementOf(tx: Tx, householdId: string, id: string): Promise<StatementRow> {
  const [row] = await tx<StatementRow[]>`
    select s.id, s.payment_method_id as "methodId", c.seq, s.closes_on::text as "closesOn", s.version
      from public.card_statements s join public.billing_cycles c on c.id = s.cycle_id
     where s.id = ${id} and s.household_id = ${householdId}`;
  if (!row) throw new DomainError('not_found');
  return row;
}

export async function confirmStatement({ tx }: Ctx, input: In<'confirmStatement'>): Promise<Out<'confirmStatement'>> {
  const caller = await me(tx);
  const statement = await statementOf(tx, caller.householdId, input.id);
  const method = await methodOf(tx, caller.householdId, statement.methodId, { lock: false });
  mustManage(method.payerId, await membersOf(tx, caller));
  const [row] = await tx<{ version: number }[]>`
    update public.card_statements set status = 'confirmed' where id = ${statement.id} and version = ${input.version} returning version`;
  if (!row) throw new DomainError('stale');
  return { version: row.version };
}

type AffectedPurchase = { id: string; first: number; shift: number; numbers: number[] };

/**
 * Asegura que existan los resúmenes y períodos destino de todas las compras entre el cierre viejo
 * y el nuevo antes de actualizar `closes_on` (el disparador mueve las cuotas ahí).
 */
async function ensureTargetStatements(
  ctx: Ctx, householdId: string, methodId: string, seq: number, oldClosesOn: LocalDate, newClosesOn: LocalDate,
): Promise<void> {
  const { tx } = ctx;
  const earlier = newClosesOn < oldClosesOn;
  const after = earlier ? newClosesOn : oldClosesOn;
  const until = earlier ? oldClosesOn : newClosesOn;
  const affected = await tx<AffectedPurchase[]>`
    select purchase_id as id, first_installment as first, statement_shift as shift, numbers
      from private.purchases_between_closings(${methodId}, ${after}::date, ${until}::date)`;
  for (const p of affected) {
    if (earlier && p.shift === 1) continue;
    const firstSeq = earlier ? seq + 1 : seq + p.shift;
    for (const number of p.numbers) {
      await ensureStatementForSeq(ctx, householdId, methodId, installmentSeq(firstSeq, p.first, number));
    }
  }
}

/** Corrige cierre y vencimiento, vuelve a fechar estimados y mueve los consumos entre ambas fechas. */
export async function setStatementDates(ctx: Ctx, input: In<'setStatementDates'>): Promise<Out<'setStatementDates'>> {
  const { tx } = ctx;
  const caller = await me(tx);
  const initial = await statementOf(tx, caller.householdId, input.id);
  // Orden de bloqueo: hogar y luego medio (mover compras puede crear resúmenes o períodos nuevos).
  await tx`select 1 from public.households where id = ${caller.householdId} for update`;
  const method = await methodOf(tx, caller.householdId, initial.methodId, { lock: true });
  mustManage(method.payerId, await membersOf(tx, caller));
  const statement = await statementOf(tx, caller.householdId, input.id);
  if (statement.version !== input.version) throw new DomainError('stale');
  const [crossed] = await tx`
    select 1 from public.card_statements s join public.billing_cycles c on c.id = s.cycle_id
     where s.payment_method_id = ${method.id}
       and ((c.seq < ${statement.seq} and s.closes_on >= ${input.closesOn}::date)
         or (c.seq > ${statement.seq} and s.closes_on <= ${input.closesOn}::date))
     limit 1`;
  if (crossed) throw rule('crossed_statement');
  if (input.closesOn !== statement.closesOn) {
    await ensureTargetStatements(ctx, caller.householdId, method.id, statement.seq, statement.closesOn, input.closesOn);
  }
  const [row] = await tx<{ version: number }[]>`
    update public.card_statements set closes_on = ${input.closesOn}, due_on = ${input.dueOn}, status = 'confirmed'
     where id = ${statement.id} and version = ${input.version} returning version`;
  if (!row) throw new DomainError('stale');
  if (method.closing !== null && method.due !== null) await redate(ctx, caller.householdId, method.id, method.closing, method.due);
  return { version: row.version };
}
