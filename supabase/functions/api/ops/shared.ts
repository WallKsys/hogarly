// Lo que usan varias operaciones y no es de ninguna: la moneda, el día de hoy del hogar y sus miembros.
import { currencyExponent } from '@/domain/currencies.ts';
import { todayIn, type LocalDate } from '@/domain/dateRule.ts';
import { DomainError } from '@/domain/errors.ts';
import type { Member } from '@/domain/permissions.ts';
import type { Ctx } from '../db.ts';

type Tx = Ctx['tx'];

export type Row = Member & { active: boolean };

/** Los miembros del hogar, también los que salieron. */
export const householdMembers = (tx: Tx, householdId: string) => tx<Row[]>`
  select id, display_name as name, kind::text as kind, user_id as "userId", role::text as role,
         guardian_member_id as "guardianId", split_weight::float8 as weight, status = 'active' as active
    from public.household_members where household_id = ${householdId} order by created_at, id`;

export async function householdToday({ tx, now }: Ctx, householdId: string): Promise<LocalDate> {
  const [home] = await tx<{ time_zone: string }[]>`select time_zone from public.households where id = ${householdId}`;
  return todayIn(home!.time_zone, now);
}

export function checkCurrency(code: string | undefined): void {
  if (code !== undefined && currencyExponent(code) === undefined) throw new DomainError('bad_input');
}
