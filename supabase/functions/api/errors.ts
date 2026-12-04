// Traducción de cualquier error a la respuesta de la función: una clave de src/domain/errors.ts.
// Los códigos de PostgreSQL se quedan acá; la app nunca los ve.
import { DomainError, type ErrorKey } from '@/domain/errors.ts';

export const STATUS: Record<ErrorKey, number> = {
  unauthenticated: 401,
  bad_input: 400,
  no_household: 403,
  no_permission: 403,
  not_found: 404,
  stale: 409,
  already_exists: 409,
  rule: 422,
  unexpected: 500,
};

// Un Map y no un objeto: un código como `constructor` no encuentra nada heredado.
const FROM_POSTGRES = new Map<string, DomainError>([
  ['28000', new DomainError('no_household')],
  ['42501', new DomainError('no_permission')],
  ['P0002', new DomainError('not_found')],
  ['22023', new DomainError('bad_input')],
  ['23505', new DomainError('already_exists')],
  ['23514', new DomainError('rule', { reason: 'integrity' })],
]);

export type Failure = { status: number; error: { key: ErrorKey } & Record<string, unknown> };

export function toFailure(e: unknown): Failure {
  const code = (e as { code?: unknown } | null)?.code;
  const known = e instanceof DomainError ? e : typeof code === 'string' ? FROM_POSTGRES.get(code) : undefined;
  if (!known) {
    console.error('api: error inesperado', e);
    return { status: STATUS.unexpected, error: { key: 'unexpected' } };
  }
  return { status: STATUS[known.key], error: { ...known.data, key: known.key } };
}
