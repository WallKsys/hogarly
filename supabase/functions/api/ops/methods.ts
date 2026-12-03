// Medios y tarjetas. Cada miembro administra los que paga él o alguien a su cargo; quien
// administra el hogar, todos (canManage). Guardar bloquea el hogar, como una salida: así nadie
// queda pagando un medio activo después de salir, y los bloqueos van en el mismo orden (hogar,
// medio, tarjetas y resúmenes).
import type { z } from 'zod';
import type { contract } from '@/domain/api/index.ts';
import { DomainError } from '@/domain/errors.ts';
import type { Ctx } from '../db.ts';
import { activePerson, membersOf, methodOf, mustManage, rule } from './access.ts';
import { lockedCaller, me } from './me.ts';
import { statementsAfterSave } from './statements.ts';

type In<O extends keyof typeof contract> = z.output<(typeof contract)[O]['input']>;
type Out<O extends keyof typeof contract> = z.output<(typeof contract)[O]['output']>;

/** `version`: la que se abrió. Si alguien lo cambió antes, la escritura no encuentra la fila: `stale`. */
export async function savePaymentMethod(ctx: Ctx, input: In<'savePaymentMethod'>): Promise<Out<'savePaymentMethod'>> {
  const { tx } = ctx;
  const caller = await lockedCaller(tx);
  const members = await membersOf(tx, caller);
  const old = input.id === undefined ? null : await methodOf(tx, caller.householdId, input.id, { lock: true });
  if (old) {
    mustManage(old.payerId, members);
    if (old.archived) throw rule('archived');
  }
  mustManage(input.payerId, members);
  if (input.payerId !== null) {
    const payer = members.all.find((m) => m.id === input.payerId);
    if (!payer) throw new DomainError('not_found');
    if (!payer.active) throw rule('integrity');
  } else if (input.closing !== null) {
    throw rule('needs_payer');
  }
  if (input.assignedId !== null) activePerson(members.all, input.assignedId);
  // Al crear, también frena un reintento después de una respuesta perdida.
  const [taken] = await tx`select 1 from public.payment_methods
                            where household_id = ${caller.householdId} and archived_at is null
                              and lower(name) = lower(${input.name}) and id is distinct from ${input.id ?? null}::uuid`;
  if (taken) throw new DomainError('already_exists');

  const columns = {
    name: input.name,
    payer_member_id: input.payerId,
    default_split_mode: input.splitMode,
    assigned_member_id: input.assignedId,
    allows_installments: input.installments,
    closing_rule: input.closing === null ? null : tx.json(input.closing),
    due_rule: input.due === null ? null : tx.json(input.due),
  };
  const [row] = old
    ? await tx<{ id: string; version: number }[]>`update public.payment_methods set ${tx(columns)}
                                                  where id = ${old.id} and version = ${input.version!} returning id, version`
    : await tx<{ id: string; version: number }[]>`insert into public.payment_methods ${tx({ household_id: caller.householdId, ...columns })}
                                                  returning id, version`;
  if (!row) throw new DomainError('stale');
  await statementsAfterSave(ctx, caller.householdId, row.id, old, input);
  return { methodId: row.id, version: row.version };
}

export async function saveCard({ tx }: Ctx, input: In<'saveCard'>): Promise<Out<'saveCard'>> {
  const caller = await lockedCaller(tx);
  const members = await membersOf(tx, caller);
  const method = await methodOf(tx, caller.householdId, input.methodId, { lock: true });
  mustManage(method.payerId, members);
  if (method.archived) throw rule('archived');
  activePerson(members.all, input.holderId);
  if (input.assignedId !== null) activePerson(members.all, input.assignedId);
  const [taken] = await tx`select 1 from public.payment_cards
                            where payment_method_id = ${method.id} and archived_at is null and holder_member_id = ${input.holderId}
                              and lower(label) is not distinct from lower(${input.label}) and id is distinct from ${input.id ?? null}::uuid`;
  if (taken) throw new DomainError('already_exists');

  const columns = {
    holder_member_id: input.holderId,
    label: input.label,
    split_mode: input.splitMode,
    assigned_member_id: input.assignedId,
  };
  if (input.id === undefined) {
    const [created] = await tx<{ id: string; version: number }[]>`
      insert into public.payment_cards ${tx({ household_id: caller.householdId, payment_method_id: method.id, ...columns })}
      returning id, version`;
    return { cardId: created!.id, version: created!.version };
  }
  const [old] = await tx<{ methodId: string; archived: boolean }[]>`
    select payment_method_id as "methodId", archived_at is not null as archived
      from public.payment_cards where id = ${input.id} and household_id = ${caller.householdId} for update`;
  if (!old) throw new DomainError('not_found');
  if (old.methodId !== method.id) throw new DomainError('bad_input'); // una tarjeta no cambia de medio
  if (old.archived) throw rule('archived');
  const [row] = await tx<{ id: string; version: number }[]>`
    update public.payment_cards set ${tx(columns)} where id = ${input.id} and version = ${input.version!} returning id, version`;
  if (!row) throw new DomainError('stale');
  return { cardId: row.id, version: row.version };
}

/** Con sus tarjetas. Bloquea el hogar como una salida, que archiva los mismos medios y tarjetas. */
export async function archivePaymentMethod({ tx, now }: Ctx, input: In<'archivePaymentMethod'>): Promise<null> {
  const caller = await lockedCaller(tx);
  const method = await methodOf(tx, caller.householdId, input.id, { lock: true });
  mustManage(method.payerId, await membersOf(tx, caller));
  await tx`update public.payment_cards set archived_at = ${now} where payment_method_id = ${method.id} and archived_at is null`;
  await tx`update public.payment_methods set archived_at = ${now} where id = ${method.id} and archived_at is null`;
  return null;
}

export async function archiveCard({ tx, now }: Ctx, input: In<'archiveCard'>): Promise<null> {
  const caller = await me(tx);
  const [card] = await tx<{ methodId: string }[]>`
    select payment_method_id as "methodId" from public.payment_cards where id = ${input.id} and household_id = ${caller.householdId}`;
  if (!card) throw new DomainError('not_found');
  const method = await methodOf(tx, caller.householdId, card.methodId, { lock: false });
  mustManage(method.payerId, await membersOf(tx, caller));
  await tx`update public.payment_cards set archived_at = coalesce(archived_at, ${now}) where id = ${input.id}`;
  return null;
}
