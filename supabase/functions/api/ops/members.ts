// Miembros, fondo común, reparto y salidas. Las reglas salen de src/domain/permissions.ts y
// splitChange.ts; la base vuelve a controlar al confirmar que quede un administrador y que el
// reparto sume.
import type { z } from 'zod';
import type { contract } from '@/domain/api/index.ts';
import { DomainError, type RuleReason } from '@/domain/errors.ts';
import { canBeGuardian, canDropRole, exitBlockers, type Member } from '@/domain/permissions.ts';
import type { SplitBasis } from '@/domain/split.ts';
import { initialWeight, planSplitChange } from '@/domain/splitChange.ts';
import type { Ctx } from '../db.ts';
import { admin, me, type Me } from './me.ts';

type Tx = Ctx['tx'];
type In<O extends keyof typeof contract> = z.output<(typeof contract)[O]['input']>;
type Out<O extends keyof typeof contract> = z.output<(typeof contract)[O]['output']>;

type Row = Member & { active: boolean };

const rule = (reason: RuleReason, data: Record<string, unknown> = {}) => new DomainError('rule', { reason, ...data });

/** Los miembros del hogar, también los que salieron. */
const householdMembers = (tx: Tx, householdId: string) => tx<Row[]>`
  select id, display_name as name, kind::text as kind, user_id as "userId", role::text as role,
         guardian_member_id as "guardianId", split_weight::float8 as weight, status = 'active' as active
    from public.household_members where household_id = ${householdId} order by created_at, id`;

async function splitBasis(tx: Tx, householdId: string): Promise<SplitBasis> {
  const [home] = await tx<{ split_basis: SplitBasis }[]>`select split_basis from public.households where id = ${householdId}`;
  if (!home) throw new DomainError('no_household');
  return home.split_basis;
}

/** Un miembro activo. Uno que salió, de otro hogar o que no existe da lo mismo. */
function activeMember(all: Row[], id: string): Row {
  const found = all.find((m) => m.id === id && m.active);
  if (!found) throw new DomainError('not_found');
  return found;
}

/** Quien va a responder: alguien del hogar que puede hacerlo. */
function guardian(all: Row[], id: string, need: { admin: boolean }): Row {
  const found = all.find((m) => m.id === id);
  if (!found) throw new DomainError('not_found');
  if (!found.active || !canBeGuardian(found, need)) throw rule('guardian_invalid');
  return found;
}

/**
 * Quien llama, con el hogar bloqueado: para roles, responsables y salidas. El rol y los miembros
 * se miran después del bloqueo, así dos administradores que se quitan el rol a la vez se ordenan
 * y nadie queda a cargo de alguien que salió mientras tanto.
 */
async function lockedCaller(tx: Tx): Promise<Me> {
  const { householdId } = await me(tx);
  await tx`select 1 from public.households where id = ${householdId} for update`;
  return me(tx);
}

async function lockedAdmin(tx: Tx): Promise<Me> {
  const caller = await lockedCaller(tx);
  if (caller.role !== 'admin') throw new DomainError('no_permission');
  return caller;
}

export async function addUnconnectedMember({ tx }: Ctx, input: In<'addUnconnectedMember'>): Promise<Out<'addUnconnectedMember'>> {
  const { householdId } = await lockedAdmin(tx);
  const all = await householdMembers(tx, householdId);
  guardian(all, input.guardianId, { admin: false });
  // Un reintento después de una respuesta perdida no agrega a la misma persona dos veces.
  const sameName = (m: Row) => m.active && m.kind === 'person' && m.userId === null && m.name.toLowerCase() === input.name.toLowerCase();
  if (all.some(sameName)) throw new DomainError('already_exists');
  const [row] = await tx<{ id: string }[]>`
    insert into public.household_members (household_id, guardian_member_id, display_name, split_weight)
    values (${householdId}, ${input.guardianId}, ${input.name}, ${initialWeight(await splitBasis(tx, householdId))})
    returning id`;
  return { memberId: row!.id };
}

/** Cambia solo lo que llegó. Con un cambio de rol o de responsable se bloquea el hogar. */
export async function updateMember({ tx }: Ctx, input: In<'updateMember'>): Promise<null> {
  const lock = input.role !== undefined || input.guardianId !== undefined;
  const caller = lock ? await lockedAdmin(tx) : await admin(tx);
  const all = await householdMembers(tx, caller.householdId);
  const member = activeMember(all, input.id);
  if (input.guardianId !== undefined) {
    if (member.userId !== null) throw rule('guardian_invalid'); // un registrado no tiene responsable
    guardian(all, input.guardianId, { admin: false });
  }
  if (input.role === 'member' && member.role === 'admin' && !canDropRole(member, all.filter((m) => m.active))) {
    throw rule('last_admin');
  }
  const changes = Object.fromEntries(Object.entries({
    display_name: input.name,
    role: input.role,
    guardian_member_id: input.guardianId,
  }).filter(([, value]) => value !== undefined));
  if (Object.keys(changes).length === 0) return null;
  await tx`update public.household_members set ${tx(changes)} where id = ${member.id}`;
  return null;
}

/**
 * El reparto completo. La escritura del hogar con la versión que se abrió lo bloquea; si alguien
 * cambió el reparto antes, no encuentra la fila: `stale`.
 */
export async function setHouseholdSplit({ tx }: Ctx, input: In<'setHouseholdSplit'>): Promise<null> {
  const { householdId } = await admin(tx);
  const opened = await tx`update public.households set split_basis = ${input.basis}
                           where id = ${householdId} and split_version = ${input.version}`;
  if (opened.count !== 1) throw new DomainError('stale');
  const people = (await householdMembers(tx, householdId)).filter((m) => m.active && m.kind === 'person');
  const plan = planSplitChange(people.map((m) => m.id), input.basis, input.values);
  if (!plan.ok) throw rule(plan.error, plan.remaining === undefined ? {} : { remaining: plan.remaining });
  for (const { memberId, weight } of plan.weights) {
    await tx`update public.household_members set split_weight = ${weight} where id = ${memberId}`;
  }
  return null;
}

/** Uno mismo puede salir; un administrador puede sacar a otro. Pierde el acceso en el momento. */
export async function deactivateMember(ctx: Ctx, input: In<'deactivateMember'>): Promise<null> {
  const { tx } = ctx;
  const caller = await lockedCaller(tx);
  if (input.id !== caller.memberId && caller.role !== 'admin') throw new DomainError('no_permission');
  const all = await householdMembers(tx, caller.householdId);
  const member = activeMember(all, input.id);
  const [blocker] = exitBlockers(member, all.filter((m) => m.active), await splitBasis(tx, caller.householdId));
  if (blocker) throw rule(blocker);
  // Nadie responde por sus propios pagos al salir.
  if (guardian(all, input.guardianId, { admin: true }).id === member.id) throw rule('guardian_invalid');
  if (!input.archive && await hasResources(tx, member.id)) throw rule('has_resources');
  await leave(ctx, caller.householdId, member.id, input.guardianId);
  return null;
}

async function hasResources(tx: Tx, memberId: string): Promise<boolean> {
  const [row] = await tx<{ any: boolean }[]>`
    select exists (select 1 from public.payment_methods where payer_member_id = ${memberId} and archived_at is null)
        or exists (select 1 from public.payment_cards where holder_member_id = ${memberId} and archived_at is null) as any`;
  return row!.any;
}

/**
 * Se archivan sus medios (con sus tarjetas) y sus tarjetas, lo que queda deja de asignarle gastos,
 * se anulan sus invitaciones y su responsable pasa a responder por sus pagos y los de los ex
 * miembros que tenía a cargo. Su propia fila va al final: después de ella, si es quien llama, ya
 * no ve el hogar. Los saldos y las cuotas se controlan desde la fase 3b.
 */
async function leave({ tx, now }: Ctx, householdId: string, memberId: string, guardianId: string): Promise<void> {
  await tx`update public.payment_cards set archived_at = ${now}
            where household_id = ${householdId} and archived_at is null
              and (holder_member_id = ${memberId}
                   or payment_method_id in (select id from public.payment_methods where payer_member_id = ${memberId}))`;
  await tx`update public.payment_methods set archived_at = ${now} where payer_member_id = ${memberId} and archived_at is null`;
  await tx`update public.payment_methods set default_split_mode = 'ask_always', assigned_member_id = null
            where assigned_member_id = ${memberId} and archived_at is null`;
  await tx`update public.payment_cards set split_mode = 'ask_always', assigned_member_id = null
            where assigned_member_id = ${memberId} and archived_at is null`;
  await tx`update public.household_invitations set revoked_at = ${now}
            where household_id = ${householdId} and member_id = ${memberId} and accepted_at is null and revoked_at is null`;
  await tx`update public.household_members set guardian_member_id = ${guardianId} where guardian_member_id = ${memberId}`;
  await tx`update public.household_members
              set status = 'inactive', left_at = ${now}, role = 'member', split_weight = 0, guardian_member_id = ${guardianId}
            where id = ${memberId}`;
}

export async function enableFund({ tx }: Ctx, input: In<'enableFund'>): Promise<Out<'enableFund'>> {
  const { householdId } = await lockedAdmin(tx);
  const all = await householdMembers(tx, householdId);
  guardian(all, input.guardianId, { admin: false });
  const fund = all.find((m) => m.kind === 'fund');
  if (fund?.active) throw new DomainError('already_exists');
  if (fund) {
    await tx`update public.household_members
                set status = 'active', left_at = null, display_name = ${input.name}, guardian_member_id = ${input.guardianId}
              where id = ${fund.id}`;
    return { memberId: fund.id };
  }
  const [row] = await tx<{ id: string }[]>`
    insert into public.household_members (household_id, kind, display_name, guardian_member_id, split_weight)
    values (${householdId}, 'fund', ${input.name}, ${input.guardianId}, 0)
    returning id`;
  return { memberId: row!.id };
}
