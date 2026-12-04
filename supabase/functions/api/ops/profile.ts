import type { z } from 'zod';
import type { contract } from '@/domain/api/index.ts';
import { DomainError } from '@/domain/errors.ts';
import type { Ctx } from '../db.ts';

/** Cambia solo las columnas que llegaron. La política deja tocar únicamente la fila propia. */
export async function setMyProfile({ tx }: Ctx, input: z.output<typeof contract.setMyProfile.input>): Promise<null> {
  const [me] = await tx`select private.my_member_id() as id`;
  if (!me?.id) throw new DomainError('no_household');
  const changes = Object.fromEntries(Object.entries({
    display_name: input.displayName,
    visibility: input.visibility,
    notifications_enabled: input.notifications,
  }).filter(([, value]) => value !== undefined));
  if (Object.keys(changes).length === 0) return null;
  const updated = await tx`update public.household_members set ${tx(changes)} where id = ${me.id}`;
  if (updated.count !== 1) throw new DomainError('no_household');
  return null;
}
