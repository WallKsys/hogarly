import type { Input, Output } from '@/domain/api';
import { callApi } from '@/lib/api';
import { supabase } from '@/lib/supabase';

export type MyInvitation = { id: string; householdName: string; invitedBy: string };
/** `status` lo calcula `api` con la hora del servidor; `date`: cuándo vence o venció, se aceptó o se anuló. */
export type Invitation = Output<'invitations'>[number];

export const myInvitationsKey = (userId: string | null) => ['my-invitations', userId] as const;
export const invitationsKey = (userId: string | null) => ['invitations', userId] as const;

/** Lo que ve quien todavía no es miembro (sigue en SQL: lee lo que no ve y no decide nada). */
export async function fetchMyInvitations(): Promise<MyInvitation[]> {
  const { data, error } = await supabase.rpc('preview_invitation');
  if (error) throw error;
  return data.map((i) => ({ id: i.id, householdName: i.household_name, invitedBy: i.invited_by }));
}

/** El hogar al que entra. Un reintento de la misma invitación devuelve el mismo hogar. */
export async function acceptInvitation(invitationId: string): Promise<string> {
  const { householdId } = await callApi('acceptInvitation', { invitationId });
  return householdId;
}

export function fetchInvitations(): Promise<Invitation[]> {
  return callApi('invitations', {});
}

export async function createInvitation(i: Input<'createInvitation'>): Promise<void> {
  await callApi('createInvitation', i);
}

export async function revokeInvitation(id: string): Promise<void> {
  await callApi('revokeInvitation', { id });
}

/**
 * `confirmName` solo al borrar el hogar. Si ya había salido y se perdió la respuesta, `api`
 * responde `no_household` y la app relee el hogar (rereadIfNoHousehold): lleva a la pantalla sin hogar.
 */
export async function leaveHousehold(l: Input<'leaveHousehold'>): Promise<void> {
  await callApi('leaveHousehold', l);
}
