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

/**
 * Quien llama, con el hogar bloqueado: para roles, responsables, salidas y reclamos de perfiles.
 * El rol y los miembros se miran después del bloqueo, así dos administradores que se quitan el rol
 * a la vez se ordenan y nadie queda a cargo de alguien que salió mientras tanto.
 */
export async function lockedCaller(tx: Ctx['tx']): Promise<Me> {
  const { householdId } = await me(tx);
  await tx`select 1 from public.households where id = ${householdId} for update`;
  return me(tx);
}

export async function lockedAdmin(tx: Ctx['tx']): Promise<Me> {
  const caller = await lockedCaller(tx);
  if (caller.role !== 'admin') throw new DomainError('no_permission');
  return caller;
}
