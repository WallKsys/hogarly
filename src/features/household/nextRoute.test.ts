import { nextRoute } from '@/features/household/nextRoute';

const ready = (householdId: string | null) => ({ status: 'ready', householdId }) as const;

test.each([
  ['loading', { status: 'loading' }, 'splash'],
  ['signed-out', { status: 'loading' }, 'sign-in'],
  ['signed-out', ready('h1'), 'sign-in'],
  ['offline', { status: 'loading' }, 'retry'],
  ['signed-in', { status: 'loading' }, 'splash'],
  ['signed-in', { status: 'error' }, 'retry'],
  ['signed-in', ready(null), 'onboarding'],
  ['signed-in', ready('h1'), 'home'],
] as const)('%s + %j → %s', (session, membership, route) =>
  expect(nextRoute(session, membership)).toBe(route));
