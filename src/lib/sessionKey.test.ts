import { createClient } from '@supabase/supabase-js';
import { sessionStorageKey } from '@/lib/sessionKey';

jest.mock('@supabase/supabase-js', () => ({ createClient: jest.fn(() => ({})) }));

// Con este nombre ya está guardada la sesión en los celulares: cambiarlo obliga a volver a entrar.
test('el nombre sale del primer tramo del host', () => {
  expect(sessionStorageKey('https://abcdef.supabase.co')).toBe('sb-abcdef-auth-token');
});

test('el cliente de Supabase guarda la sesión con ese nombre', () => {
  process.env.EXPO_PUBLIC_SUPABASE_URL = 'https://abcdef.supabase.co';
  process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY = 'anon';
  jest.isolateModules(() => require('@/lib/supabase'));
  expect(createClient).toHaveBeenCalledWith(
    'https://abcdef.supabase.co', 'anon',
    { auth: expect.objectContaining({ storageKey: 'sb-abcdef-auth-token' }) },
  );
});
