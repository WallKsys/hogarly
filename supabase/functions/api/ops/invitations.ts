// Invitaciones: crear, anular, aceptar y la lista con su estado. El email de quien llama sale
// siempre de su cuenta de Google verificada (private.my_email()), nunca de la entrada. Quien acepta
// todavía no es miembro: lee y escribe por las políticas angostas de la migración 15.
import type { z } from 'zod';
import type { contract } from '@/domain/api/index.ts';
import { todayIn } from '@/domain/dateRule.ts';
import { DomainError, type RuleReason } from '@/domain/errors.ts';
import { initialName, invitationStatus, statusDate } from '@/domain/invitations.ts';
import type { SplitBasis } from '@/domain/split.ts';
import { initialWeight } from '@/domain/splitChange.ts';
import type { Ctx } from '../db.ts';
import { admin, lockedAdmin } from './me.ts';

type In<O extends keyof typeof contract> = z.output<(typeof contract)[O]['input']>;
type Out<O extends keyof typeof contract> = z.output<(typeof contract)[O]['output']>;

const rule = (reason: RuleReason) => new DomainError('rule', { reason });

export async function createInvitation({ tx, now }: Ctx, input: In<'createInvitation'>): Promise<Out<'createInvitation'>> {
  // Reclamar un perfil cambia quién es miembro: con el hogar bloqueado, como al aceptar.
  const { householdId } = input.memberId === null ? await admin(tx) : await lockedAdmin(tx);
  if (input.memberId !== null) {
    const [profile] = await tx<{ claimable: boolean }[]>`
      select kind = 'person' and user_id is null and status = 'active' as claimable
        from public.household_members where id = ${input.memberId} and household_id = ${householdId}`;
    if (!profile) throw new DomainError('not_found');
    if (!profile.claimable) throw rule('not_claimable');
  }
  const [taken] = await tx<{ taken: boolean }[]>`select private.email_in_my_household(${input.email}) as taken`;
  if (taken!.taken) throw new DomainError('already_exists');
  // Una vencida sin usar ya no ocupa el lugar de ese email.
  await tx`update public.household_invitations set revoked_at = ${now}
            where household_id = ${householdId} and email = ${input.email}
              and accepted_at is null and revoked_at is null and expires_at <= ${now}`;
  if (input.memberId !== null) {
    // Un perfil lo reclama una sola persona: la invitación nueva reemplaza a la de otro email.
    await tx`update public.household_invitations set revoked_at = ${now}
              where household_id = ${householdId} and member_id = ${input.memberId} and email <> ${input.email}
                and accepted_at is null and revoked_at is null`;
  }
  // Quién invita lo pone la base. Otra pendiente para el mismo email: already_exists (índice único).
  const [row] = await tx<{ id: string }[]>`
    insert into public.household_invitations (household_id, email, member_id, role)
    values (${householdId}, ${input.email}, ${input.memberId}, ${input.role})
    returning id`;
  return { invitationId: row!.id };
}

export async function revokeInvitation({ tx, now }: Ctx, input: In<'revokeInvitation'>): Promise<null> {
  const { householdId } = await admin(tx);
  const revoked = await tx`update public.household_invitations set revoked_at = ${now}
                            where id = ${input.id} and household_id = ${householdId}
                              and accepted_at is null and revoked_at is null`;
  if (revoked.count !== 1) throw new DomainError('not_found');
  return null;
}

export async function invitations({ tx, now }: Ctx, _input: In<'invitations'>): Promise<Out<'invitations'>> {
  const { householdId } = await admin(tx);
  const [home] = await tx<{ time_zone: string }[]>`select time_zone from public.households where id = ${householdId}`;
  const rows = await tx<{ id: string; email: string; acceptedAt: Date | null; revokedAt: Date | null; expiresAt: Date }[]>`
    select id, email, accepted_at as "acceptedAt", revoked_at as "revokedAt", expires_at as "expiresAt"
      from public.household_invitations where household_id = ${householdId} order by created_at desc, id`;
  return rows.map((inv) => ({
    id: inv.id,
    email: inv.email,
    status: invitationStatus(inv, now),
    date: todayIn(home!.time_zone, statusDate(inv)),
  }));
}

type Invitation = { household_id: string; member_id: string | null; role: 'admin' | 'member' };

/**
 * Ajena, vencida, anulada o usada da lo mismo que una que no existe, sin decir de qué hogar es.
 * Primero se bloquea el hogar y después la invitación, como las demás escrituras: de dos pedidos
 * con la misma invitación entra uno; el otro ya la encuentra usada.
 */
export async function acceptInvitation({ tx, now }: Ctx, input: In<'acceptInvitation'>): Promise<Out<'acceptInvitation'>> {
  const [mine] = await tx<{ id: string | null }[]>`select private.my_household_id() as id`;
  if (mine?.id) {
    // Un reintento después de una respuesta perdida: ya entró con esta invitación.
    const [used] = await tx`select 1 from public.household_invitations
                             where id = ${input.invitationId} and household_id = ${mine.id}
                               and email = private.my_email() and accepted_at is not null`;
    if (used) return { householdId: mine.id };
    throw new DomainError('already_exists');
  }
  const [found] = await tx<{ household_id: string }[]>`
    select household_id from public.household_invitations where id = ${input.invitationId} and email = private.my_email()`;
  if (!found) throw new DomainError('not_found');
  const [home] = await tx<{ default_visibility: string; split_basis: SplitBasis }[]>`
    select default_visibility, split_basis from public.households where id = ${found.household_id} for update`;
  const [inv] = await tx<Invitation[]>`
    select household_id, member_id, role::text as role from public.household_invitations
     where id = ${input.invitationId} and email = private.my_email()
       and accepted_at is null and revoked_at is null and expires_at > ${now}
       for update`;
  if (!home || !inv) throw new DomainError('not_found');

  if (inv.member_id !== null) {
    const claimed = await tx`
      update public.household_members
         set user_id = auth.uid(), guardian_member_id = null, role = ${inv.role}, visibility = ${home.default_visibility}
       where id = ${inv.member_id} and household_id = ${inv.household_id}
         and user_id is null and kind = 'person' and status = 'active'`;
    if (claimed.count !== 1) throw rule('not_claimable');
  } else {
    const [me] = await tx<{ email: string; fullName: unknown }[]>`
      select private.my_email() as email, auth.jwt() -> 'user_metadata' -> 'full_name' as "fullName"`;
    await tx`insert into public.household_members (household_id, user_id, display_name, role, visibility, split_weight)
             values (${inv.household_id}, auth.uid(), ${initialName(me!.fullName, me!.email)}, ${inv.role},
                     ${home.default_visibility}, ${initialWeight(home.split_basis)})`;
  }
  // Ya dentro del hogar: la marca usada.
  await tx`update public.household_invitations set accepted_at = ${now} where id = ${input.invitationId}`;
  return { householdId: inv.household_id };
}
