import { todayIn, type LocalDate } from '@/domain/dateRule';
import { fetchMyHouseholdId } from '@/features/household/api';
import { supabase } from '@/lib/supabase';

export type MyInvitation = { id: string; householdName: string; invitedBy: string };
export type InvitationStatus = 'pending' | 'accepted' | 'revoked' | 'expired';
/** `date`: cuándo vence o venció, se aceptó o se anuló. */
export type Invitation = { id: string; email: string; status: InvitationStatus; date: LocalDate };

export const myInvitationsKey = (userId: string | null) => ['my-invitations', userId] as const;
export const invitationsKey = (userId: string | null) => ['invitations', userId] as const;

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

type Dates = { accepted_at: string | null; revoked_at: string | null; expires_at: string };

export function invitationStatus(dates: Dates, now: Date): InvitationStatus {
  if (dates.accepted_at) return 'accepted';
  if (dates.revoked_at) return 'revoked';
  return new Date(dates.expires_at) <= now ? 'expired' : 'pending';
}

export async function fetchInvitations(): Promise<Invitation[]> {
  const [household, invitations] = await Promise.all([
    supabase.from('households').select('time_zone').single(),
    supabase.from('household_invitations').select('id, email, accepted_at, revoked_at, expires_at').order('created_at', { ascending: false }),
  ]);
  if (household.error) throw household.error;
  if (invitations.error) throw invitations.error;
  const now = new Date();
  return invitations.data.map((i) => ({
    id: i.id,
    email: i.email,
    status: invitationStatus(i, now),
    date: todayIn(household.data.time_zone, new Date(i.accepted_at ?? i.revoked_at ?? i.expires_at)),
  }));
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
