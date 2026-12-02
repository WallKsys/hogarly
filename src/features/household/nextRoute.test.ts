import { nextRoute } from '@/features/household/nextRoute';

const ready = (householdId: string | null) => ({ status: 'ready', householdId }) as const;

test.each([
  ['loading', { status: 'loading' }, 'loading', 'splash'],
  ['signed-out', { status: 'loading' }, 'loading', 'sign-in'],
  ['signed-out', ready('h1'), 'some', 'sign-in'],
  ['offline', { status: 'loading' }, 'loading', 'retry'],
  ['signed-in', { status: 'loading' }, 'loading', 'splash'],
  ['signed-in', { status: 'error' }, 'loading', 'retry'],
  ['signed-in', ready(null), 'loading', 'splash'],
  ['signed-in', ready(null), 'error', 'retry'],
  ['signed-in', ready(null), 'some', 'invited'],
  ['signed-in', ready(null), 'none', 'onboarding'],
  ['signed-in', ready('h1'), 'loading', 'home'],
  ['signed-in', ready('h1'), 'some', 'home'],
] as const)('%s + %j + invitaciones %s → %s', (session, membership, invitations, route) =>
  expect(nextRoute(session, membership, invitations)).toBe(route));
