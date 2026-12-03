import { initialName, invitationStatus, statusDate } from './invitations';

const now = new Date('2026-12-02T12:00:00Z');
const at = (iso: string) => new Date(iso);

test.each([
  ['aceptada', { acceptedAt: at('2026-12-02T10:00:00Z'), revokedAt: null, expiresAt: at('2026-12-01T00:00:00Z') }, 'accepted'],
  ['anulada', { acceptedAt: null, revokedAt: at('2026-12-02T10:00:00Z'), expiresAt: at('2026-12-01T00:00:00Z') }, 'revoked'],
  ['vencida', { acceptedAt: null, revokedAt: null, expiresAt: at('2026-12-02T11:00:00Z') }, 'expired'],
  ['vence justo ahora', { acceptedAt: null, revokedAt: null, expiresAt: now }, 'expired'],
  ['pendiente', { acceptedAt: null, revokedAt: null, expiresAt: at('2026-12-02T13:00:00Z') }, 'pending'],
] as const)('%s', (_name, dates, status) => expect(invitationStatus(dates, now)).toBe(status));

test('la fecha de cada una: cuándo se aceptó o anuló, o cuándo vence', () => {
  const expiresAt = at('2026-12-09T12:00:00Z');
  expect(statusDate({ acceptedAt: at('2026-12-03T00:00:00Z'), revokedAt: null, expiresAt })).toEqual(at('2026-12-03T00:00:00Z'));
  expect(statusDate({ acceptedAt: null, revokedAt: at('2026-12-04T00:00:00Z'), expiresAt })).toEqual(at('2026-12-04T00:00:00Z'));
  expect(statusDate({ acceptedAt: null, revokedAt: null, expiresAt })).toBe(expiresAt);
});

test.each([
  ['el de su cuenta, sin espacios', '  Eva Pérez ', 'eva@example.test', 'Eva Pérez'],
  ['sin nombre, lo de antes de la @', undefined, 'eva.p@example.test', 'eva.p'],
  ['un nombre en blanco no cuenta', '   ', 'eva@example.test', 'eva'],
  ['algo que no es texto tampoco', 42, 'eva@example.test', 'eva'],
  ['hasta 40 letras', 'ñ'.repeat(45), 'eva@example.test', 'ñ'.repeat(40)],
  ['sin partir un emoji', `${'a'.repeat(39)}😀😀`, 'eva@example.test', `${'a'.repeat(39)}😀`],
  ['el email también, hasta 40', 'x'.repeat(0), `${'e'.repeat(50)}@example.test`, 'e'.repeat(40)],
])('nombre inicial: %s', (_name, fullName, email, expected) => expect(initialName(fullName, email)).toBe(expected));
