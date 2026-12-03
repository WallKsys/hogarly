import { AuthApiError, AuthInvalidJwtError, AuthRetryableFetchError } from '@supabase/supabase-js';
import { verify, type GetClaims } from './auth.ts';
import { toFailure } from './errors.ts';

const claims = { sub: '00000000-0000-0000-0000-0000000000a1', role: 'authenticated', exp: 1 };
const answers = (result: Awaited<ReturnType<GetClaims>>): GetClaims => jest.fn(async () => result);

test('un token de usuario vale con todos sus datos verificados', async () => {
  const getClaims = answers({ data: { claims }, error: null });
  await expect(verify('Bearer abc', getClaims)).resolves.toEqual(claims);
  expect(getClaims).toHaveBeenCalledWith('abc');
});

test.each([
  ['sin encabezado', null, answers({ data: { claims }, error: null })],
  ['sin Bearer', 'abc', answers({ data: { claims }, error: null })],
  ['el token de anon', 'Bearer abc', answers({ data: { claims: { role: 'anon' } }, error: null })],
  ['sin sub', 'Bearer abc', answers({ data: { claims: { role: 'authenticated' } }, error: null })],
  ['firma o forma inválida', 'Bearer abc', answers({ data: null, error: new AuthInvalidJwtError('Invalid JWT signature') })],
  ['vencido o de un usuario que no existe', 'Bearer abc', answers({ data: null, error: new AuthApiError('User from sub claim in JWT does not exist', 403, 'user_not_found') })],
])('%s es unauthenticated', async (_name, header, getClaims) => {
  await expect(verify(header, getClaims)).rejects.toMatchObject({ key: 'unauthenticated' });
});

// Si Auth no responde, la sesión no venció: es un error inesperado, que se registra.
test.each([
  ['Auth o las claves no se alcanzan', new AuthRetryableFetchError('fetch failed', 0)],
  ['Auth contesta 503', new AuthRetryableFetchError('Service Unavailable', 503)],
  ['Auth contesta 500', new AuthApiError('Internal error', 500, 'unexpected_failure')],
])('%s no es unauthenticated: sale como unexpected y queda en el log', async (_name, error) => {
  const thrown = await verify('Bearer abc', answers({ data: null, error })).catch((e: unknown) => e);
  expect(thrown).toBe(error);
  const log = jest.spyOn(console, 'error').mockImplementation(() => {});
  expect(toFailure(thrown)).toEqual({ status: 500, error: { key: 'unexpected' } });
  expect(log).toHaveBeenCalledWith(expect.any(String), error);
  log.mockRestore();
});
