import type { SessionStatus } from '@/features/auth/SessionProvider';

export type Membership = { status: 'loading' | 'error' } | { status: 'ready'; householdId: string | null };
/** Invitaciones para quien no tiene hogar. */
export type Invitations = 'loading' | 'error' | 'none' | 'some';
export type Route = 'splash' | 'sign-in' | 'expired' | 'retry' | 'invited' | 'onboarding' | 'home';

export function nextRoute(session: SessionStatus, membership: Membership, invitations: Invitations): Route {
  if (session === 'loading') return 'splash';
  if (session === 'signed-out') return 'sign-in';
  if (session === 'expired') return 'expired';
  // Sin respuesta del servidor no se sabe si ya tiene hogar: nunca se asume que no.
  if (session === 'offline' || membership.status === 'error') return 'retry';
  if (membership.status !== 'ready') return 'splash';
  if (membership.householdId) return 'home';
  if (invitations === 'error') return 'retry';
  if (invitations === 'loading') return 'splash';
  return invitations === 'some' ? 'invited' : 'onboarding';
}
