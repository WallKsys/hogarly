// Períodos a demanda. Lo que ya existe se lee sin esperar; solo si falta se bloquea el hogar
// (para que dos llamadas a la vez no creen el mismo) y se vuelve a mirar antes de crear.
import { cyclesToDate, cyclesToSeq, type Cycle, type Edges } from '@/domain/cycles.ts';
import type { DateRule, LocalDate } from '@/domain/dateRule.ts';
import { DomainError } from '@/domain/errors.ts';
import type { Ctx } from '../db.ts';

type Tx = Ctx['tx'];

const cycleOn = async (tx: Tx, householdId: string, date: LocalDate): Promise<string | undefined> =>
  (await tx<{ id: string }[]>`select id from public.billing_cycles
                               where household_id = ${householdId} and ${date}::date between starts_on and ends_on`)[0]?.id;

const cycleNumbered = async (tx: Tx, householdId: string, seq: number): Promise<string | undefined> =>
  (await tx<{ id: string }[]>`select id from public.billing_cycles where household_id = ${householdId} and seq = ${seq}`)[0]?.id;

/** Bloquea el hogar hasta el final de la transacción y devuelve la regla del período. */
async function lockHousehold(tx: Tx, householdId: string): Promise<DateRule> {
  const [home] = await tx<{ period_rule: DateRule }[]>`select period_rule from public.households where id = ${householdId} for update`;
  if (!home) throw new DomainError('not_found');
  return home.period_rule;
}

async function edges(tx: Tx, householdId: string): Promise<Edges | null> {
  const rows = await tx<Cycle[]>`
    (select seq, starts_on::text as "startsOn", ends_on::text as "endsOn" from public.billing_cycles
      where household_id = ${householdId} order by seq limit 1)
    union all
    (select seq, starts_on::text, ends_on::text from public.billing_cycles
      where household_id = ${householdId} order by seq desc limit 1)`;
  const [first, last] = rows;
  return first && last ? { first, last } : null;
}

async function insert(tx: Tx, householdId: string, cycles: Cycle[]): Promise<void> {
  if (cycles.length === 0) return;
  await tx`insert into public.billing_cycles ${tx(cycles.map((c) => ({
    household_id: householdId, seq: c.seq, starts_on: c.startsOn, ends_on: c.endsOn,
  })))}`;
}

/** El período de una fecha (el de hoy, el de un gasto o el de la primera cuota). */
export async function ensureCycleForDate({ tx }: Ctx, householdId: string, date: LocalDate): Promise<string> {
  const found = await cycleOn(tx, householdId, date);
  if (found) return found;
  const rule = await lockHousehold(tx, householdId);
  const meanwhile = await cycleOn(tx, householdId, date);
  if (meanwhile) return meanwhile;
  await insert(tx, householdId, cyclesToDate(rule, await edges(tx, householdId), date));
  return (await cycleOn(tx, householdId, date))!;
}

/** El período por orden: la cuota k va en el número del primero + k. */
export async function ensureCycleForSeq({ tx }: Ctx, householdId: string, seq: number): Promise<string> {
  const found = await cycleNumbered(tx, householdId, seq);
  if (found) return found;
  const rule = await lockHousehold(tx, householdId);
  const meanwhile = await cycleNumbered(tx, householdId, seq);
  if (meanwhile) return meanwhile;
  const known = await edges(tx, householdId);
  if (!known) throw new DomainError('not_found');
  await insert(tx, householdId, cyclesToSeq(rule, known, seq));
  return (await cycleNumbered(tx, householdId, seq))!;
}
