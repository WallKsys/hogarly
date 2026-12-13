// Miembros, fondo común, reparto y salidas. Las reglas salen de src/domain/permissions.ts y
// splitChange.ts; la base vuelve a controlar al confirmar que quede un administrador y que el
// reparto sume.
import type { z } from 'zod';
import type { contract } from '@/domain/api/index.ts';
import { DomainError, type RuleReason } from '@/domain/errors.ts';
import { exitTakesShare, proposeExitSplit } from '@/domain/exitSplit.ts';
import { canBeGuardian, canDropRole, exitBalancePolicy, exitBlockers, type Member } from '@/domain/permissions.ts';
import { isEqualValues, type SplitBasis } from '@/domain/split.ts';
import { initialWeight, planSplitChange, type SplitValue } from '@/domain/splitChange.ts';
import type { Ctx } from '../db.ts';
import { admin, lockedAdmin, lockedCaller, type Me } from './me.ts';

type Tx = Ctx['tx'];
type In<O extends keyof typeof contract> = z.output<(typeof contract)[O]['input']>;
type Out<O extends keyof typeof contract> = z.output<(typeof contract)[O]['output']>;

export type Row = Member & { active: boolean };

const rule = (reason: RuleReason, data: Record<string, unknown> = {}) => new DomainError('rule', { reason, ...data });

/** Los miembros del hogar, también los que salieron. */
export const householdMembers = (tx: Tx, householdId: string) => tx<Row[]>`
  select id, display_name as name, kind::text as kind, user_id as "userId", role::text as role,
         guardian_member_id as "guardianId", split_weight::float8 as weight, status = 'active' as active
    from public.household_members where household_id = ${householdId} order by created_at, id`;

async function splitBasis(tx: Tx, householdId: string): Promise<SplitBasis> {
  const [home] = await tx<{ split_basis: SplitBasis }[]>`select split_basis from public.households where id = ${householdId}`;
  if (!home) throw new DomainError('no_household');
  return home.split_basis;
}

/** En partes iguales cada uno participa o no. */
function checkEqualValues(basis: SplitBasis, values: { value: number }[]): void {
  if (basis === 'equal' && !isEqualValues(values.map((v) => v.value))) throw new DomainError('bad_input');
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
export async function setHouseholdSplit({ tx }: Ctx, input: In<'setHouseholdSplit'>): Promise<Out<'setHouseholdSplit'>> {
  const { householdId } = await admin(tx);
  checkEqualValues(input.basis, input.values);
  const opened = await tx`update public.households set split_basis = ${input.basis}
                           where id = ${householdId} and split_version = ${input.version}`;
  if (opened.count !== 1) throw new DomainError('stale');
  const people = (await householdMembers(tx, householdId)).filter((m) => m.active && m.kind === 'person');
  const plan = planSplitChange(people.map((m) => m.id), input.basis, input.values);
  if (!plan.ok) throw rule(plan.error, plan.remaining === undefined ? {} : { remaining: plan.remaining });
  await writeWeights(tx, plan.weights);
  // Cada parte la sube: la que vale es la que queda.
  const [home] = await tx<{ split_version: number }[]>`select split_version from public.households where id = ${householdId}`;
  return { version: home!.split_version };
}

/** Uno mismo puede salir; un administrador puede sacar a otro. Pierde el acceso en el momento. */
export async function deactivateMember(ctx: Ctx, input: In<'deactivateMember'>): Promise<null> {
  const caller = await lockedCaller(ctx.tx);
  if (input.id !== caller.memberId && caller.role !== 'admin') throw new DomainError('no_permission');
  const all = await householdMembers(ctx.tx, caller.householdId);
  await exit(ctx, caller, all, activeMember(all, input.id), { ...input, allowBalance: input.allowBalance === true });
  return null;
}

/**
 * Salir del propio hogar. El único registrado lo borra entero (con todo lo que tiene) si escribe
 * bien su nombre. Si no, los sucesores pasan a administrar y el primer administrador que queda
 * responde por sus pagos; después, lo mismo que deactivateMember.
 */
export async function leaveHousehold(ctx: Ctx, input: In<'leaveHousehold'>): Promise<null> {
  const { tx } = ctx;
  const caller = await lockedCaller(tx);
  let all = await householdMembers(tx, caller.householdId);
  if (!all.some((m) => m.active && m.userId !== null && m.id !== caller.memberId)) {
    const [home] = await tx<{ name: string }[]>`select name from public.households where id = ${caller.householdId}`;
    if (input.confirmName !== home!.name.trim()) throw rule('name_mismatch');
    // La base lo vuelve a exigir (households_api_delete): si no borró nada, no se dice que salió.
    const deleted = await tx`delete from public.households where id = ${caller.householdId}`;
    if (deleted.count !== 1) {
      throw new Error(`leaveHousehold: el último registrado no pudo borrar el hogar ${caller.householdId} (borró ${deleted.count})`);
    }
    return null;
  }
  if (input.successors.length > 0) {
    if (caller.role !== 'admin') throw new DomainError('no_permission');
    for (const id of input.successors) {
      const successor = all.find((m) => m.id === id);
      if (!successor) throw new DomainError('not_found');
      if (!successor.active || successor.userId === null || successor.id === caller.memberId) throw rule('successor_invalid');
    }
    await tx`update public.household_members set role = 'admin' where id = any(${input.successors}::uuid[])`;
    all = await householdMembers(tx, caller.householdId);
  }
  const heir = all.find((m) => m.active && m.role === 'admin' && m.id !== caller.memberId);
  if (!heir) throw rule('needs_admin');
  await exit(ctx, caller, all, activeMember(all, caller.memberId), {
    guardianId: heir.id, archive: input.archive, split: input.split, allowBalance: input.allowBalance === true,
  });
  return null;
}

type Exit = { guardianId: string; archive: boolean; split?: In<'deactivateMember'>['split']; allowBalance: boolean };

/**
 * Con saldos o pagos sin confirmar no se sale (ni se borra la cuenta) sin más: la regla es
 * `exitBalancePolicy`. Con los saldos apagados en el hogar no se mira. Lee con la identidad de quien
 * llama, así que la conexión tiene que tenerla puesta.
 */
export async function checkExitBalance(tx: Ctx['tx'], input: {
  householdId: string; callerId: string; leaverId: string; activeAdmins: string[]; allowBalance: boolean;
}): Promise<void> {
  const [home] = await tx<{ settlement_enabled: boolean }[]>`
    select settlement_enabled from public.households where id = ${input.householdId}`;
  if (!home!.settlement_enabled) return;
  const debts = await tx<{ otherId: string; hasPending: boolean }[]>`
    select other_member_id as "otherId", has_pending as "hasPending" from private.member_exit_debts(${input.leaverId})`;
  const policy = exitBalancePolicy({ ...input, counterparties: debts.map((d) => d.otherId) });
  if (policy === 'blocked' || (policy === 'needs_warning' && !input.allowBalance)) {
    throw rule(debts.some((d) => d.hasPending) ? 'has_pending_payments' : 'has_balance');
  }
}

/** Lo que frena una salida, y la salida. `guardianId` (un administrador) responde por sus pagos. */
async function exit(ctx: Ctx, caller: Me, all: Row[], member: Row, { guardianId, archive, split, allowBalance }: Exit): Promise<void> {
  const [blocker] = exitBlockers(member, all.filter((m) => m.active));
  if (blocker) throw rule(blocker);
  // Nadie responde por sus propios pagos al salir.
  if (guardian(all, guardianId, { admin: true }).id === member.id) throw rule('guardian_invalid');
  if (!archive && await hasResources(ctx.tx, member.id)) throw rule('has_resources');
  await checkExitBalance(ctx.tx, {
    householdId: caller.householdId, callerId: caller.memberId, leaverId: member.id, allowBalance,
    activeAdmins: all.filter((x) => x.active && x.role === 'admin').map((x) => x.id),
  });
  await passShare(ctx.tx, caller, all, member, split);
  await leave(ctx, caller.householdId, member.id, guardianId);
}

/**
 * Su parte pasa a los que quedan, en la misma transacción: como la mandó un administrador o, si
 * no mandó nada, en proporción. Que sume lo vuelve a controlar la base al confirmar.
 */
async function passShare(tx: Tx, caller: Me, all: Row[], member: Row, split: Exit['split']): Promise<void> {
  const basis = await splitBasis(tx, caller.householdId);
  const people = all.filter((m) => m.active && m.kind === 'person');
  let values: SplitValue[];
  if (split) {
    if (caller.role !== 'admin') throw new DomainError('no_permission');
    const [home] = await tx<{ split_version: number }[]>`select split_version from public.households where id = ${caller.householdId}`;
    if (home!.split_version !== split.version) throw new DomainError('stale');
    checkEqualValues(basis, split.values);
    values = split.values;
  } else if (exitTakesShare(basis, people, member.id)) {
    values = proposeExitSplit(basis, people, member.id);
  } else {
    return;
  }
  const plan = planSplitChange(people.filter((m) => m.id !== member.id).map((m) => m.id), basis, values);
  if (!plan.ok) throw rule(plan.error, plan.remaining === undefined ? {} : { remaining: plan.remaining });
  await writeWeights(tx, plan.weights);
}

async function writeWeights(tx: Tx, weights: { memberId: string; weight: number }[]): Promise<void> {
  for (const { memberId, weight } of weights) {
    await tx`update public.household_members set split_weight = ${weight} where id = ${memberId}`;
  }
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
