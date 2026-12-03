// Categorías: las administra quien administra el hogar. Campos sueltos: gana el último que guarda.
import type { z } from 'zod';
import type { contract } from '@/domain/api/index.ts';
import { DomainError } from '@/domain/errors.ts';
import type { Ctx } from '../db.ts';
import { rule } from './access.ts';
import { admin } from './me.ts';

type In<O extends keyof typeof contract> = z.output<(typeof contract)[O]['input']>;
type Out<O extends keyof typeof contract> = z.output<(typeof contract)[O]['output']>;

/** Una categoría de mi hogar, bloqueada hasta el final de la transacción. */
async function categoryOf(tx: Ctx['tx'], householdId: string, id: string): Promise<{ archived: boolean }> {
  const [row] = await tx<{ archived: boolean }[]>`
    select archived_at is not null as archived from public.categories
     where id = ${id} and household_id = ${householdId} for update`;
  if (!row) throw new DomainError('not_found');
  return row;
}

export async function saveCategory({ tx }: Ctx, input: In<'saveCategory'>): Promise<Out<'saveCategory'>> {
  const { householdId } = await admin(tx);
  if (input.id !== undefined && (await categoryOf(tx, householdId, input.id)).archived) throw rule('archived');
  // Como el índice categories_active_name. Al crear, también frena un reintento tras una respuesta perdida.
  const [taken] = await tx`select 1 from public.categories
                            where household_id = ${householdId} and archived_at is null
                              and lower(btrim(name)) = lower(${input.name}) and id is distinct from ${input.id ?? null}::uuid`;
  if (taken) throw new DomainError('already_exists');

  const columns = { name: input.name, ...(input.icon !== undefined && { icon: input.icon }) };
  if (input.id !== undefined) {
    await tx`update public.categories set ${tx(columns)} where id = ${input.id}`;
    return { categoryId: input.id };
  }
  const [created] = await tx<{ id: string }[]>`
    insert into public.categories ${tx({ household_id: householdId, ...columns })} returning id`;
  return { categoryId: created!.id };
}

/** Con la hora del servidor. Si ya estaba archivada (un reintento), queda como estaba. */
export async function archiveCategory({ tx, now }: Ctx, input: In<'archiveCategory'>): Promise<null> {
  const { householdId } = await admin(tx);
  if (!(await categoryOf(tx, householdId, input.id)).archived) {
    await tx`update public.categories set archived_at = ${now} where id = ${input.id}`;
  }
  return null;
}
