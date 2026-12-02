import type { SessionStatus } from '@/features/auth/SessionProvider';

export type Membership = { status: 'loading' | 'error' } | { status: 'ready'; householdId: string | null };
export type Route = 'splash' | 'sign-in' | 'retry' | 'onboarding' | 'home';

export function nextRoute(session: SessionStatus, membership: Membership): Route {
  if (session === 'loading') return 'splash';
  if (session === 'signed-out') return 'sign-in';
  // Sin respuesta del servidor no se sabe si ya tiene hogar: nunca se asume que no.
  if (session === 'offline' || membership.status === 'error') return 'retry';
  if (membership.status !== 'ready') return 'splash';
  return membership.householdId ? 'home' : 'onboarding';
}
