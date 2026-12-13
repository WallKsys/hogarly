import type { Input, Output } from '@/contract';
import type { Member } from '@/domain/permissions';
import type { SplitBasis } from '@/domain/split';
import { callApi } from '@/lib/api';
import { supabase } from '@/lib/supabase';

export type Profile = { displayName: string; visibility: 'open' | 'private'; notifications: boolean };

export const myProfileKey = (userId: string | null) => ['my-profile', userId] as const;

/** Manda solo lo que cambió. */
export async function saveMyProfile(input: Input<'setMyProfile'>): Promise<void> {
  await callApi('setMyProfile', input);
}

export async function fetchMyProfile(userId: string): Promise<Profile> {
  const { data, error } = await supabase.from('household_members')
    .select('display_name, visibility, notifications_enabled').eq('user_id', userId).eq('status', 'active').single();
  if (error) throw error;
  return { displayName: data.display_name, visibility: data.visibility, notifications: data.notifications_enabled };
}

/** `splitVersion`: la del reparto, para mandarla al cambiarlo (ediciones a la vez). */
export type Household = { name: string; basis: SplitBasis; splitVersion: number; members: Member[] };
/** Un medio o tarjeta que se archiva si alguien sale, y quién más lo usa. */
export type Resource = { id: string; name: string; usedBy: string[] };

export const membersKey = (userId: string | null) => ['members', userId] as const;

export async function fetchMembers(): Promise<Household> {
  const [household, members] = await Promise.all([
    supabase.from('households').select('name, split_basis, split_version').single(),
    supabase.from('household_members').select('id, display_name, kind, user_id, role, guardian_member_id, split_weight')
      .eq('status', 'active').order('created_at').order('display_name'),
  ]);
  if (household.error) throw household.error;
  if (members.error) throw members.error;
  return {
    name: household.data.name,
    basis: household.data.split_basis,
    splitVersion: household.data.split_version,
    members: members.data.map((m) => ({
      id: m.id, name: m.display_name, kind: m.kind, userId: m.user_id, role: m.role,
      guardianId: m.guardian_member_id, weight: m.split_weight,
    })),
  };
}

export async function fetchMemberResources(memberId: string): Promise<Resource[]> {
  const [methods, cards] = await Promise.all([
    supabase.from('payment_methods').select('id, name').eq('payer_member_id', memberId).is('archived_at', null),
    supabase.from('payment_cards').select('id, label, payment_method_id, holder_member_id, payment_methods(name), holder:household_members!payment_cards_household_id_holder_member_id_fkey(display_name)')
      .is('archived_at', null),
  ]);
  if (methods.error) throw methods.error;
  if (cards.error) throw cards.error;
  const owned = methods.data.map((method) => ({
    id: method.id,
    name: method.name,
    usedBy: [...new Set(cards.data
      .filter((c) => c.payment_method_id === method.id && c.holder_member_id !== memberId)
      .map((c) => c.holder.display_name))],
  }));
  const ownCards = cards.data
    .filter((c) => c.holder_member_id === memberId && !methods.data.some((m) => m.id === c.payment_method_id))
    .map((c) => ({ id: c.id, name: [c.payment_methods.name, c.label].filter(Boolean).join(' · '), usedBy: [] }));
  return [...owned, ...ownCards];
}

export async function addUnconnectedMember(m: Input<'addUnconnectedMember'>): Promise<void> {
  await callApi('addUnconnectedMember', m);
}

/** Solo lo que cambió: nombre y responsable, o el rol. */
export async function updateMember(m: Input<'updateMember'>): Promise<void> {
  await callApi('updateMember', m);
}

/** `value`: 1 o 0 en partes iguales; centésimas en porcentajes. `version`: la que se abrió. */
export function setHouseholdSplit(s: Input<'setHouseholdSplit'>): Promise<Output<'setHouseholdSplit'>> {
  return callApi('setHouseholdSplit', s);
}

export async function deactivateMember(m: Input<'deactivateMember'>): Promise<void> {
  await callApi('deactivateMember', m);
}

export async function enableFund(f: Input<'enableFund'>): Promise<void> {
  await callApi('enableFund', f);
}

export type ExitBalanceStatus = { hasBalance: boolean; hasPending: boolean; counterparties: string[] };

/** Si quien sale tiene saldos distintos de cero o pagos pendientes, y con quiénes (sin montos ni privados). */
export async function fetchMemberExitStatus(memberId: string): Promise<ExitBalanceStatus> {
  const { data, error } = await (supabase.rpc as unknown as (
    fn: 'member_exit_status', args: { p_member: string },
  ) => Promise<{ data: { has_balance: boolean; has_pending: boolean; counterparties: string[] }[] | null; error: unknown }>)('member_exit_status', { p_member: memberId });
  if (error) throw error;
  const row = data?.[0];
  return {
    hasBalance: row?.has_balance ?? false,
    hasPending: row?.has_pending ?? false,
    counterparties: row?.counterparties ?? [],
  };
}
