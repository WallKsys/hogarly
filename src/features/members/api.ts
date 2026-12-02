import type { SplitBasis } from '@/domain/split';
import type { Member } from '@/features/members/members';
import { supabase } from '@/lib/supabase';

export type Profile = { displayName: string; visibility: 'open' | 'private'; notifications: boolean };

export const myProfileKey = (userId: string | null) => ['my-profile', userId] as const;

export async function fetchMyProfile(userId: string): Promise<Profile> {
  const { data, error } = await supabase.from('household_members')
    .select('display_name, visibility, notifications_enabled').eq('user_id', userId).eq('status', 'active').single();
  if (error) throw error;
  return { displayName: data.display_name, visibility: data.visibility, notifications: data.notifications_enabled };
}

export async function setMyProfile(profile: Profile): Promise<void> {
  const { error } = await supabase.rpc('set_my_profile', {
    p_display_name: profile.displayName,
    p_visibility: profile.visibility,
    p_notifications: profile.notifications,
  });
  if (error) throw error;
}

export type Household = { name: string; basis: SplitBasis; members: Member[] };
/** Un medio o tarjeta que se archiva si alguien sale, y quién más lo usa. */
export type Resource = { id: string; name: string; usedBy: string[] };

export const membersKey = (userId: string | null) => ['members', userId] as const;

export async function fetchMembers(): Promise<Household> {
  const [household, members] = await Promise.all([
    supabase.from('households').select('name, split_basis').single(),
    supabase.from('household_members').select('id, display_name, kind, user_id, role, guardian_member_id, split_weight')
      .eq('status', 'active').order('created_at').order('display_name'),
  ]);
  if (household.error) throw household.error;
  if (members.error) throw members.error;
  return {
    name: household.data.name,
    basis: household.data.split_basis,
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

export async function addUnconnectedMember(m: { name: string; guardianId: string }): Promise<void> {
  const { error } = await supabase.rpc('add_unconnected_member', { p_display_name: m.name, p_guardian: m.guardianId });
  if (error) throw error;
}

export async function updateMember(m: Pick<Member, 'id' | 'name' | 'role' | 'guardianId'>): Promise<void> {
  const { error } = await supabase.rpc('update_member', {
    p_member: m.id,
    p_display_name: m.name,
    p_role: m.role,
    p_guardian: m.guardianId as string, // la función admite null; el tipo generado, no
  });
  if (error) throw error;
}

/** `value`: 1 o 0 en partes iguales; centésimas en porcentajes. */
export async function setHouseholdSplit(s: { basis: SplitBasis; values: { memberId: string; value: number }[] }): Promise<void> {
  const { error } = await supabase.rpc('set_household_split', {
    p_basis: s.basis,
    p_weights: s.values.map(({ memberId, value }) => ({ member_id: memberId, weight: s.basis === 'percentage' ? value / 100 : value })),
  });
  if (error) throw error;
}

export async function deactivateMember(m: { id: string; guardianId: string; archive: boolean }): Promise<void> {
  const { error } = await supabase.rpc('deactivate_member', { p_member: m.id, p_guardian: m.guardianId, p_archive: m.archive });
  if (error) throw error;
}

export async function enableFund(f: { name: string; guardianId: string }): Promise<void> {
  const { error } = await supabase.rpc('enable_fund', { p_display_name: f.name, p_guardian: f.guardianId });
  if (error) throw error;
}
