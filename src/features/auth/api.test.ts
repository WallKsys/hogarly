import { AuthError } from '@supabase/supabase-js';
import { GoogleSignin } from '@react-native-google-signin/google-signin';
import { supabase } from '@/lib/supabase';
import { signInWithGoogle, signOut } from '@/features/auth/api';
import { signingOut } from '@/lib/intent';

jest.mock('@react-native-google-signin/google-signin', () => ({
  GoogleSignin: {
    configure: jest.fn(),
    hasPlayServices: jest.fn(async () => true),
    signIn: jest.fn(),
    signOut: jest.fn(async () => null),
  },
}));
jest.mock('@/lib/supabase', () => ({
  supabase: { auth: { signInWithIdToken: jest.fn(), signOut: jest.fn() } },
}));

const google = jest.mocked(GoogleSignin);
const auth = jest.mocked(supabase.auth);
const picked = (idToken: string | null) => ({ type: 'success', data: { idToken } }) as never;

beforeEach(() => {
  jest.clearAllMocks();
  auth.signInWithIdToken.mockResolvedValue({ data: {}, error: null } as never);
  auth.signOut.mockResolvedValue({ error: null });
  google.signOut.mockResolvedValue(null);
});

test('con la cuenta elegida, entra a Supabase con su token', async () => {
  google.signIn.mockResolvedValue(picked('token-1'));
  await expect(signInWithGoogle()).resolves.toBe('signed-in');
  expect(auth.signInWithIdToken).toHaveBeenCalledWith({ provider: 'google', token: 'token-1' });
});

test('si la persona cancela, no se llama a Supabase', async () => {
  google.signIn.mockResolvedValue({ type: 'cancelled', data: null });
  await expect(signInWithGoogle()).resolves.toBe('cancelled');
  expect(auth.signInWithIdToken).not.toHaveBeenCalled();
});

test('sin token es un error', async () => {
  google.signIn.mockResolvedValue(picked(null));
  await expect(signInWithGoogle()).rejects.toBeInstanceOf(AuthError);
  expect(auth.signInWithIdToken).not.toHaveBeenCalled();
});

test('un error de Google llega como AuthError', async () => {
  google.signIn.mockRejectedValue(new Error('DEVELOPER_ERROR'));
  await expect(signInWithGoogle()).rejects.toBeInstanceOf(AuthError);
});

test('un error de Supabase se lanza', async () => {
  google.signIn.mockResolvedValue(picked('token-1'));
  auth.signInWithIdToken.mockResolvedValue({ data: {}, error: new AuthError('rechazado') } as never);
  await expect(signInWithGoogle()).rejects.toThrow('rechazado');
});

test('salir cierra solo este celular', async () => {
  await signOut();
  expect(google.signOut).toHaveBeenCalled();
  expect(auth.signOut).toHaveBeenCalledWith({ scope: 'local' });
});

test('salir cierra Supabase aunque Google falle', async () => {
  google.signOut.mockRejectedValue(new Error('sin Google'));
  await signOut();
  expect(auth.signOut).toHaveBeenCalled();
});

test('si Supabase no cierra la sesión, se avisa', async () => {
  auth.signOut.mockResolvedValue({ error: new AuthError('no cerró') });
  await expect(signOut()).rejects.toThrow('no cerró');
});

test('cerrar sesión queda marcado como pedido hasta volver a entrar', async () => {
  auth.signOut.mockResolvedValue({ error: null });
  await signOut();
  expect(signingOut()).toBe(true);
  google.signIn.mockResolvedValue({ type: 'cancelled', data: null });
  await signInWithGoogle();
  expect(signingOut()).toBe(false);
});
