import { DomainError } from '@/domain/errors.ts';
import { toFailure } from './errors.ts';

// Lo que lanza el cliente de PostgreSQL: un error con su código.
const pg = (code: string) => Object.assign(new Error('desde la base'), { code });

test.each([
  ['28000', 'no_household', 403],
  ['42501', 'no_permission', 403],
  ['P0002', 'not_found', 404],
  ['22023', 'bad_input', 400],
  ['23505', 'already_exists', 409],
])('el código %s es %s', (code, key, status) => {
  expect(toFailure(pg(code))).toEqual({ status, error: { key } });
});

test('23514 es una regla, de integridad', () => {
  expect(toFailure(pg('23514'))).toEqual({ status: 422, error: { key: 'rule', reason: 'integrity' } });
});

test('un error del dominio sale con su clave y sus datos', () => {
  expect(toFailure(new DomainError('stale', { version: 3 }))).toEqual({ status: 409, error: { key: 'stale', version: 3 } });
  expect(toFailure(new DomainError('unauthenticated'))).toEqual({ status: 401, error: { key: 'unauthenticated' } });
});

test('cualquier otro error es unexpected: se registra entero y no se devuelve', () => {
  const log = jest.spyOn(console, 'error').mockImplementation(() => {});
  const error = pg('40P01');
  expect(toFailure(error)).toEqual({ status: 500, error: { key: 'unexpected' } });
  expect(toFailure(new TypeError('x is undefined'))).toEqual({ status: 500, error: { key: 'unexpected' } });
  expect(log).toHaveBeenCalledWith(expect.any(String), error);
  log.mockRestore();
});

test.each(['constructor', 'toString', '__proto__', 'hasOwnProperty'])('un código como %s (de Object.prototype) es unexpected, con 500', (code) => {
  const log = jest.spyOn(console, 'error').mockImplementation(() => {});
  expect(toFailure(pg(code))).toEqual({ status: 500, error: { key: 'unexpected' } });
  expect(log).toHaveBeenCalled();
  log.mockRestore();
});
