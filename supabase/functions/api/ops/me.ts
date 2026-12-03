// Quien llama, como miembro activo de su hogar. Sale de la identidad verificada, nunca de la entrada.
import { DomainError } from '@/domain/errors.ts';
import type { Ctx } from '../db.ts';

export type Me = { memberId: string; householdId: string; role: 'admin' | 'member' };

export async function me(tx: Ctx['tx']): Promise<Me> {
  const [row] = await tx<Me[]>`select id as "memberId", household_id as "householdId", role::text as role
                                from public.household_members where id = private.my_member_id()`;
  if (!row) throw new DomainError('no_household');
  return row;
}

export async function admin(tx: Ctx['tx']): Promise<Me> {
  const caller = await me(tx);
  if (caller.role !== 'admin') throw new DomainError('no_permission');
  return caller;
}
