// Quién puede con un medio (src/domain/permissions.ts, canManage) y el medio de mi hogar. Lo usan
// las operaciones de medios, tarjetas y resúmenes.
import type { AnyDateRule } from '@/domain/dateRule.ts';
import { DomainError, type RuleReason } from '@/domain/errors.ts';
import { canManage } from '@/domain/permissions.ts';
import type { Ctx } from '../db.ts';
import type { Me } from './me.ts';
import { householdMembers, type Row } from './members.ts';

type Tx = Ctx['tx'];

export const rule = (reason: RuleReason) => new DomainError('rule', { reason });

/** Los miembros del hogar (también los que salieron) y quien llama entre ellos. */
export async function membersOf(tx: Tx, caller: Me): Promise<{ me: Row; all: Row[] }> {
  const all = await householdMembers(tx, caller.householdId);
  return { me: all.find((m) => m.id === caller.memberId)!, all };
}

/** Si no administra un medio que paga `payerId` (nadie, como el efectivo): no_permission. */
export function mustManage(payerId: string | null, { me, all }: { me: Row; all: Row[] }): void {
  if (!canManage(payerId, me, all.filter((m) => m.active))) throw new DomainError('no_permission');
}

/** Una persona activa del hogar: quien usa una tarjeta o a quien se le asignan los gastos. */
export function activePerson(all: Row[], id: string): void {
  const found = all.find((m) => m.id === id);
  if (!found) throw new DomainError('not_found');
  if (!found.active || found.kind !== 'person') throw rule('integrity');
}

export type MethodRow = {
  id: string;
  payerId: string | null;
  closing: AnyDateRule | null;
  due: AnyDateRule | null;
  archived: boolean;
};

/** Un medio de mi hogar, bloqueado hasta el final de la transacción (o sin bloquear, para leer). */
export async function methodOf(tx: Tx, householdId: string, id: string, { lock }: { lock: boolean }): Promise<MethodRow> {
  const rows = await tx<MethodRow[]>`
    select id, payer_member_id as "payerId", closing_rule as closing, due_rule as due, archived_at is not null as archived
      from public.payment_methods where id = ${id} and household_id = ${householdId}
       ${lock ? tx`for update` : tx``}`;
  if (!rows[0]) throw new DomainError('not_found');
  return rows[0];
}
