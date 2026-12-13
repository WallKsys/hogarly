import type { z } from 'zod';
import type { contract } from '@/domain/api/index.ts';
import { currencyExponent } from '@/domain/currencies.ts';
import { redateFuture, type Cycle } from '@/domain/cycles.ts';
import { todayIn, type LocalDate } from '@/domain/dateRule.ts';
import { DomainError } from '@/domain/errors.ts';
import { checkSplit, fromWeight, isEqualValues } from '@/domain/split.ts';
import type { Ctx } from '../db.ts';
import { ensureCycleForDate } from './cycles.ts';
import { admin, me } from './me.ts';

type In<O extends keyof typeof contract> = z.output<(typeof contract)[O]['input']>;
type Out<O extends keyof typeof contract> = z.output<(typeof contract)[O]['output']>;

/** La zona tiene que existir para la base (las fechas guardadas) y para `todayIn`. */
async function checkTimeZone({ tx, now }: Ctx, timeZone: string): Promise<void> {
  const [zone] = await tx`select 1 from pg_catalog.pg_timezone_names where name = ${timeZone}`;
  try {
    todayIn(timeZone, now);
  } catch {
    throw new DomainError('bad_input');
  }
  if (!zone) throw new DomainError('bad_input');
}

async function householdToday(ctx: Ctx, householdId: string): Promise<LocalDate> {
  const [home] = await ctx.tx<{ time_zone: string }[]>`select time_zone from public.households where id = ${householdId}`;
  if (!home) throw new DomainError('no_household');
  return todayIn(home.time_zone, ctx.now);
}

/**
 * Antes de ser miembro no se puede releer el hogar: nada de `returning` hasta insertar mi fila.
 * Un reenvío del mismo id (respuesta perdida) devuelve el hogar que ya se creó.
 */
export async function createHousehold(ctx: Ctx, input: In<'createHousehold'>): Promise<Out<'createHousehold'>> {
  const { tx } = ctx;
  const id = input.id.toLowerCase();
  const [mine] = await tx<{ id: string | null }[]>`select private.my_household_id() as id`;
  if (mine?.id) {
    if (mine.id === id) return { householdId: id };
    throw new DomainError('already_exists');
  }
  await checkTimeZone(ctx, input.timeZone);
  // Los decimales los decide la moneda, no la app: el que manda tiene que coincidir.
  const exponent = currencyExponent(input.currencyCode);
  if (exponent === undefined || exponent !== input.currencyExponent) throw new DomainError('bad_input');
  const weights = [input.myWeight, ...input.unconnected.map((m) => m.splitWeight)];
  const values = weights.map((w) => fromWeight(input.splitBasis, w));
  if (input.splitBasis === 'equal' && !isEqualValues(values)) throw new DomainError('bad_input');
  const split = checkSplit(input.splitBasis, values);
  if (!split.ok) throw new DomainError('rule', { reason: 'split_total', remaining: split.remaining });

  await tx`insert into public.households ${tx({
    id, name: input.name, currency_code: input.currencyCode, currency_exponent: exponent,
    time_zone: input.timeZone, period_rule: tx.json(input.periodRule), default_visibility: input.defaultVisibility,
    split_basis: input.splitBasis,
  })}`;
  await tx`insert into public.household_members (household_id, user_id, display_name, role, visibility, split_weight)
           values (${id}, auth.uid(), ${input.displayName}, 'admin', ${input.defaultVisibility}, ${input.myWeight})`;
  const { memberId } = await me(tx);
  if (input.unconnected.length > 0) {
    await tx`insert into public.household_members ${tx(input.unconnected.map((m) => ({
      household_id: id, guardian_member_id: memberId, display_name: m.displayName, split_weight: m.splitWeight,
    })))}`;
  }
  if (input.categories.length > 0) {
    await tx`insert into public.categories ${tx(input.categories.map((name) => ({ household_id: id, name })))}`;
  }
  await tx`insert into public.payment_methods (household_id, name, default_split_mode)
           values (${id}, ${input.cashName}, 'household_rule')`;
  await ensureCycleForDate(ctx, id, todayIn(input.timeZone, ctx.now));
  return { householdId: id };
}

/** Cambia solo las columnas que llegaron. */
export async function updateHousehold(ctx: Ctx, input: In<'updateHousehold'>): Promise<null> {
  const { householdId } = await admin(ctx.tx);
  if (input.timeZone !== undefined) await checkTimeZone(ctx, input.timeZone);
  const exponent = input.currencyCode === undefined ? undefined : currencyExponent(input.currencyCode);
  if (input.currencyCode !== undefined && exponent === undefined) throw new DomainError('bad_input');
  const changes = Object.fromEntries(Object.entries({
    name: input.name,
    currency_code: input.currencyCode,
    currency_exponent: exponent,
    default_visibility: input.defaultVisibility,
    settlement_enabled: input.settlementEnabled,
    card_counting: input.cardCounting,
    time_zone: input.timeZone,
  }).filter(([, value]) => value !== undefined));
  if (Object.keys(changes).length === 0) return null;
  const updated = await ctx.tx`update public.households set ${ctx.tx(changes)} where id = ${householdId}`;
  if (updated.count !== 1) throw new DomainError('no_household');
  return null;
}

/**
 * El período en curso es el de la regla anterior (se crea si falta) y, como los pasados, no
 * cambia. Los futuros se vuelven a fechar con la nueva, con el mismo número.
 */
export async function setPeriodRule(ctx: Ctx, input: In<'setPeriodRule'>): Promise<null> {
  const { tx } = ctx;
  const { householdId } = await admin(tx);
  // Cambia todo el hogar: se bloquea antes de mirar los períodos.
  const [home] = await tx<{ time_zone: string }[]>`select time_zone from public.households where id = ${householdId} for update`;
  const today = todayIn(home!.time_zone, ctx.now);
  const currentId = await ensureCycleForDate(ctx, householdId, today);
  await tx`update public.households set period_rule = ${tx.json(input.rule)} where id = ${householdId}`;

  const rows = await tx<(Cycle & { id: string })[]>`
    select id, seq, starts_on::text as "startsOn", ends_on::text as "endsOn" from public.billing_cycles
     where household_id = ${householdId} and (id = ${currentId} or starts_on > ${today}::date)`;
  const current = rows.find((c) => c.id === currentId)!;
  const future = rows.filter((c) => c.id !== currentId);
  for (const c of redateFuture(input.rule, current, future)) {
    await tx`update public.billing_cycles set starts_on = ${c.startsOn}, ends_on = ${c.endsOn}
              where household_id = ${householdId} and seq = ${c.seq}`;
  }
  return null;
}

/** El período de hoy, con el "hoy" del servidor en la zona del hogar. */
export async function currentPeriod(ctx: Ctx, _input: In<'currentPeriod'>): Promise<Out<'currentPeriod'>> {
  const { householdId } = await me(ctx.tx);
  const today = await householdToday(ctx, householdId);
  const id = await ensureCycleForDate(ctx, householdId, today);
  const [cycle] = await ctx.tx<{ startsOn: LocalDate; endsOn: LocalDate }[]>`
    select starts_on::text as "startsOn", ends_on::text as "endsOn" from public.billing_cycles where id = ${id}`;
  return { ...cycle!, today };
}
