// Lógica de borrado de cuenta: limpia datos del usuario según las reglas del hogar (spec 5.1)
// y luego elimina la cuenta en Supabase Auth.
import type postgres from 'postgres';
import { exitTakesShare, proposeExitSplit } from '@/domain/exitSplit.ts';
import type { SplitBasis } from '@/domain/split.ts';
import { planSplitChange } from '@/domain/splitChange.ts';
import { checkExitBalance } from '../api/ops/members.ts';
import { setIdentity } from '../api/db.ts';

export type Db = postgres.Sql | postgres.TransactionSql;
export type DeleteAuthUser = (userId: string) => Promise<void>;

export type DeleteAccountResult = {
  householdDeleted: boolean;
  deletedSoloPurchases: number;
};

type MemberRow = {
  id: string;
  householdId: string;
  userId: string | null;
  kind: 'person' | 'fund';
  role: 'admin' | 'member';
  active: boolean;
  weight: number;
  createdAt: Date;
};

/**
 * Borra la cuenta de `userId`:
 * - Si no tiene hogar activo, solo borra tokens/avisos y la cuenta en Auth.
 * - Si es el único miembro registrado activo del hogar, borra el hogar completo.
 * - Si quedan otros registrados activos: pasa el rol admin al más antiguo si era el único admin,
 *   redistribuye su parte en el reparto, borra los gastos que solo lo involucran a él,
 *   archiva sus medios/tarjetas, reasigna dependientes al admin heredero y queda como ex miembro.
 */
export async function deleteAccountInTx(
  tx: postgres.TransactionSql, userId: string, now = new Date(), { allowBalance = false }: { allowBalance?: boolean } = {},
): Promise<DeleteAccountResult> {
  // La regla de saldos (y los disparadores de la salida) miran el hogar de quien llama.
  await setIdentity(tx, { sub: userId, role: 'authenticated' });
  await tx`delete from public.push_tokens where user_id = ${userId}`;
  await tx`delete from private.notification_outbox where user_id = ${userId}`;

  const [active] = await tx<{ id: string; householdId: string }[]>`
    select id, household_id as "householdId"
      from public.household_members
     where user_id = ${userId} and status = 'active'
     for update`;

  if (!active) {
    await tx`update public.household_members set user_id = null, notifications_enabled = false where user_id = ${userId}`;
    return { householdDeleted: false, deletedSoloPurchases: 0 };
  }

  const householdId = active.householdId;
  const [home] = await tx<{ id: string; splitBasis: SplitBasis }[]>`
    select id, split_basis as "splitBasis" from public.households where id = ${householdId} for update`;

  const all = await tx<MemberRow[]>`
    select id,
           household_id as "householdId",
           user_id as "userId",
           kind,
           role,
           status = 'active' as active,
           split_weight::float8 as weight,
           created_at as "createdAt"
      from public.household_members
     where household_id = ${householdId}
     order by created_at asc, id asc`;

  const otherRegistered = all.filter((m) => m.active && m.userId !== null && m.id !== active.id);
  if (otherRegistered.length === 0) {
    await tx`delete from public.households where id = ${householdId}`;
    return { householdDeleted: true, deletedSoloPurchases: 0 };
  }

  await checkExitBalance(tx, {
    householdId, callerId: active.id, leaverId: active.id, allowBalance,
    activeAdmins: all.filter((m) => m.active && m.role === 'admin').map((m) => m.id),
  });

  // Si era el único admin, el rol pasa al miembro registrado activo más antiguo.
  let heir = otherRegistered.find((m) => m.role === 'admin');
  if (!heir) {
    heir = otherRegistered[0]!;
    await tx`update public.household_members set role = 'admin' where id = ${heir.id}`;
  }

  // Redistribuir su parte del reparto común entre las personas activas que quedan.
  const activePeople = all
    .filter((m) => m.active && m.kind === 'person')
    .map((m) => ({ id: m.id, weight: m.weight }));
  if (exitTakesShare(home!.splitBasis, activePeople, active.id)) {
    const values = proposeExitSplit(home!.splitBasis, activePeople, active.id);
    const remainingIds = activePeople.filter((p) => p.id !== active.id).map((p) => p.id);
    const plan = planSplitChange(remainingIds, home!.splitBasis, values);
    if (plan.ok) {
      for (const { memberId, weight } of plan.weights) {
        await tx`update public.household_members set split_weight = ${weight} where id = ${memberId}`;
      }
    }
  }

  // Borrar los gastos (compras) que solo involucran a este miembro.
  const soloPurchases = await tx<{ id: string }[]>`
    select p.id
      from public.purchases p
     where p.household_id = ${householdId}
       and exists (select 1 from public.transactions t where t.purchase_id = p.id)
       and not exists (
         select 1 from public.transactions t
          where t.purchase_id = p.id
            and (t.paid_by_member_id <> ${active.id} or t.created_by_member_id <> ${active.id})
       )
       and not exists (
         select 1
           from public.transactions t
           join public.transaction_shares s on s.transaction_id = t.id
          where t.purchase_id = p.id
            and s.member_id <> ${active.id}
       )
       and not exists (
         select 1 from public.transactions r
          where r.refund_of_purchase_id = p.id
            and (r.paid_by_member_id <> ${active.id} or r.created_by_member_id <> ${active.id})
       )`;

  const soloIds = soloPurchases.map((p) => p.id);
  if (soloIds.length > 0) {
    await tx`update public.transactions set refund_of_purchase_id = null where refund_of_purchase_id = any(${soloIds}::uuid[])`;
    await tx`update public.recurring_occurrences set transaction_id = null
              where transaction_id in (select id from public.transactions where purchase_id = any(${soloIds}::uuid[]))`;
    await tx`delete from public.transaction_shares
              where transaction_id in (select id from public.transactions where purchase_id = any(${soloIds}::uuid[]))`;
    await tx`delete from public.transactions where purchase_id = any(${soloIds}::uuid[])`;
    await tx`delete from public.purchases where id = any(${soloIds}::uuid[])`;
  }

  // Archivar sus tarjetas y medios de pago, limpiar asignaciones, revocar invitaciones y reasignar dependientes.
  await tx`update public.payment_cards set archived_at = ${now}
            where household_id = ${householdId} and archived_at is null
              and (holder_member_id = ${active.id}
                   or payment_method_id in (select id from public.payment_methods where payer_member_id = ${active.id}))`;
  await tx`update public.payment_methods set archived_at = ${now}
            where payer_member_id = ${active.id} and archived_at is null`;
  await tx`update public.payment_methods set default_split_mode = 'ask_always', assigned_member_id = null
            where assigned_member_id = ${active.id} and archived_at is null`;
  await tx`update public.payment_cards set split_mode = 'ask_always', assigned_member_id = null
            where assigned_member_id = ${active.id} and archived_at is null`;
  await tx`update public.household_invitations set revoked_at = ${now}
            where household_id = ${householdId} and member_id = ${active.id} and accepted_at is null and revoked_at is null`;
  await tx`update public.household_members set guardian_member_id = ${heir.id} where guardian_member_id = ${active.id}`;
  await tx`update public.household_members
              set status = 'inactive',
                  left_at = ${now},
                  role = 'member',
                  split_weight = 0,
                  guardian_member_id = ${heir.id},
                  user_id = null,
                  notifications_enabled = false
            where id = ${active.id}`;

  return { householdDeleted: false, deletedSoloPurchases: soloIds.length };
}

export async function deleteAccount(
  sql: postgres.Sql,
  userId: string,
  deleteAuthUser: DeleteAuthUser,
  options: { allowBalance?: boolean } = {},
): Promise<DeleteAccountResult> {
  const outcome = await sql.begin((tx) => deleteAccountInTx(tx, userId, new Date(), options));
  await deleteAuthUser(userId);
  return outcome;
}
