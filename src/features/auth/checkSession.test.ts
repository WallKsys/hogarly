import { checkSessionIfRejected } from '@/features/auth/checkSession';
import { ApiError } from '@/lib/api';
import { supabase } from '@/lib/supabase';

jest.mock('@/lib/supabase', () => ({ supabase: { auth: { refreshSession: jest.fn(async () => ({})) } } }));

beforeEach(() => jest.clearAllMocks());

test.each([
  ['api dice que no hay sesión', new ApiError('unauthenticated'), 1],
  ['la base rechaza el token vencido', { code: 'PGRST301', message: 'JWT expired' }, 1],
  ['otra falla', new ApiError('unexpected'), 0],
  ['sin error', null, 0],
])('%s: renueva la sesión %s', (_name, error, times) => {
  checkSessionIfRejected(error);
  expect(supabase.auth.refreshSession).toHaveBeenCalledTimes(times as number);
});
