import { FunctionsFetchError, FunctionsHttpError } from '@supabase/supabase-js';
import { ApiError, callApi, errorText, isNoSignal, isOffline } from '@/lib/api';
import { es } from '@/i18n/es';
import { supabase } from '@/lib/supabase';

jest.mock('@/lib/supabase', () => ({ supabase: { functions: { invoke: jest.fn() } } }));

const invoke = supabase.functions.invoke as unknown as jest.Mock;
// Lo que devuelve `invoke` cuando la función responde con un código de error.
const httpError = (body: unknown, status = 400) => ({ data: null, error: new FunctionsHttpError({ status, json: async () => body }) });

beforeEach(() => jest.resetAllMocks());

test('manda { op, input } a la función api y devuelve el resultado', async () => {
  invoke.mockResolvedValue({ data: { ok: true, result: null }, error: null });
  await expect(callApi('setMyProfile', { displayName: 'Anita' })).resolves.toBeNull();
  expect(invoke).toHaveBeenCalledWith('api', { body: { op: 'setMyProfile', input: { displayName: 'Anita' } } });
});

test('una respuesta de error lanza ApiError con su clave y sus datos', async () => {
  invoke.mockResolvedValue(httpError({ ok: false, error: { key: 'stale', version: 3 } }));
  const error = await callApi('setMyProfile', {}).catch((e: unknown) => e);
  expect(error).toBeInstanceOf(ApiError);
  expect(error).toMatchObject({ key: 'stale', data: { version: 3 } });
});

test('sin red, o con una respuesta que no se entiende, es unexpected', async () => {
  invoke.mockResolvedValue({ data: null, error: new FunctionsFetchError(new TypeError('Network request failed')) });
  await expect(callApi('setMyProfile', {})).rejects.toMatchObject({ key: 'unexpected' });
  invoke.mockRejectedValue(new TypeError('Network request failed'));
  await expect(callApi('setMyProfile', {})).rejects.toMatchObject({ key: 'unexpected' });
  invoke.mockResolvedValue(httpError('<html>Bad gateway</html>'));
  await expect(callApi('setMyProfile', {})).rejects.toMatchObject({ key: 'unexpected' });
  invoke.mockResolvedValue({ data: { ok: false, error: { key: 'otra-cosa' } }, error: null });
  await expect(callApi('setMyProfile', {})).rejects.toMatchObject({ key: 'unexpected' });
});

test('un token rechazado antes de llegar a la función también es unauthenticated', async () => {
  invoke.mockResolvedValue(httpError({ code: 'UNAUTHORIZED_JWT', message: 'Invalid JWT' }, 401));
  await expect(callApi('setMyProfile', {})).rejects.toMatchObject({ key: 'unauthenticated' });
});

test('errorText da el texto de cada clave', () => {
  expect(errorText(null)).toBeUndefined();
  expect(errorText(new ApiError('stale'))).toBe('Alguien lo cambió mientras lo editabas');
  expect(errorText(new ApiError('no_permission'))).toBe(es.errors.no_permission);
  expect(errorText(new ApiError('rule', { reason: 'split_total' }))).toBe(es.errors.reasons.split_total);
  expect(errorText(new ApiError('rule', { reason: 'integrity' }))).toBe(es.errors.rule);
  expect(errorText(new Error('Network request failed'))).toBe(es.errors.unexpected);
  // Un código de PostgreSQL ya no significa nada para la app.
  expect(errorText({ code: '23505' })).toBe(es.errors.unexpected);
});

describe('sin señal', () => {
  test('sin respuesta HTTP (no hay red o falla el fetch) es unexpected con la marca de sin señal', async () => {
    invoke.mockResolvedValue({ data: null, error: new FunctionsFetchError(new TypeError('Network request failed')) });
    const first = await callApi('setMyProfile', {}).catch((e: unknown) => e);
    invoke.mockRejectedValue(new TypeError('Network request failed'));
    const second = await callApi('setMyProfile', {}).catch((e: unknown) => e);
    for (const error of [first, second]) {
      expect(error).toMatchObject({ key: 'unexpected' });
      expect(isNoSignal(error)).toBe(true);
    }
  });

  test('una respuesta del servidor que no se entiende no es falta de señal', async () => {
    invoke.mockResolvedValue(httpError('<html>Bad gateway</html>', 502));
    expect(isNoSignal(await callApi('setMyProfile', {}).catch((e: unknown) => e))).toBe(false);
    invoke.mockResolvedValue({ data: null, error: new FunctionsHttpError({ status: 500, json: async () => { throw new SyntaxError('no es JSON'); } }) });
    expect(isNoSignal(await callApi('setMyProfile', {}).catch((e: unknown) => e))).toBe(false);
  });

  test('un error de dominio y lo que no es un ApiError no tienen la marca', () => {
    expect(isNoSignal(new ApiError('stale'))).toBe(false);
    expect(isNoSignal(new Error('x'))).toBe(false);
    expect(isNoSignal(null)).toBe(false);
  });

  test('errorText de un error sin señal da el texto de sin señal', () => {
    expect(errorText(new ApiError('unexpected', { noSignal: true }))).toBe(es.errors.noSignal);
    expect(es.errors.noSignal).toMatch(/señal/);
  });
});

test('isOffline reconoce también cómo falla una lectura sin red', () => {
  expect(isOffline({ message: 'TypeError: Network request failed' })).toBe(true);
  expect(isOffline(new ApiError('unexpected', { noSignal: true }))).toBe(true);
  expect(isOffline({ message: 'permission denied', code: '42501' })).toBe(false);
  expect(isOffline(null)).toBe(false);
});
