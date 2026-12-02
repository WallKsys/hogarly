import { fetchMyHouseholdId } from '@/features/household/api';
import { supabase } from '@/lib/supabase';

export type MyInvitation = { id: string; householdName: string; invitedBy: string };
export type PendingInvitation = { id: string; email: string; expired: boolean };

export const myInvitationsKey = (userId: string | null) => ['my-invitations', userId] as const;
export const pendingInvitationsKey = (userId: string | null) => ['pending-invitations', userId] as const;

export async function fetchMyInvitations(): Promise<MyInvitation[]> {
  const { data, error } = await supabase.rpc('preview_invitation');
  if (error) throw error;
  return data.map((i) => ({ id: i.id, householdName: i.household_name, invitedBy: i.invited_by }));
}

export async function acceptInvitation(id: string): Promise<string> {
  const { data, error } = await supabase.rpc('accept_invitation', { p_invitation: id });
  if (!error) return data;
  // Un reintento después de una respuesta perdida: ya había entrado.
  const existing = error.code === '23505' ? await fetchMyHouseholdId() : null;
  if (!existing) throw error;
  return existing;
}

export async function fetchPendingInvitations(): Promise<PendingInvitation[]> {
  const { data, error } = await supabase.from('household_invitations').select('id, email, expires_at')
    .is('accepted_at', null).is('revoked_at', null).order('created_at');
  if (error) throw error;
  return data.map((i) => ({ id: i.id, email: i.email, expired: new Date(i.expires_at) <= new Date() }));
}

export async function createInvitation(i: { email: string; role: 'admin' | 'member'; memberId: string | null }): Promise<void> {
  const { error } = await supabase.rpc('create_invitation', {
    p_email: i.email,
    p_role: i.role,
    p_member: i.memberId as string, // la función admite null; el tipo generado, no
  });
  if (error) throw error;
}

export async function revokeInvitation(id: string): Promise<void> {
  const { error } = await supabase.rpc('revoke_invitation', { p_invitation: id });
  if (error) throw error;
}

export async function leaveHousehold(l: { confirmName: string | null; successors: string[]; archive: boolean }): Promise<void> {
  const { error } = await supabase.rpc('leave_household', {
    p_confirm_name: l.confirmName as string,
    p_successors: l.successors,
    p_archive: l.archive,
  });
  if (!error) return;
  // Un reintento después de una respuesta perdida: ya había salido.
  if (error.code === '28000' && (await fetchMyHouseholdId()) === null) return;
  throw error;
}
