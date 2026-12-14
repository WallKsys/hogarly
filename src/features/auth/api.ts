import { GoogleSignin } from '@react-native-google-signin/google-signin';
import { AuthError } from '@supabase/supabase-js';
import { doneSigningOut, startSigningOut } from '@/lib/intent';
import { supabase } from '@/lib/supabase';

export type SignInResult = 'signed-in' | 'cancelled';

// Al cargar el módulo: cerrar la sesión de Google también la necesita.
GoogleSignin.configure({ webClientId: process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID });

async function askGoogle() {
  try {
    await GoogleSignin.hasPlayServices();
    return await GoogleSignin.signIn();
  } catch (cause) {
    throw new AuthError(cause instanceof Error ? cause.message : String(cause));
  }
}

export async function signInWithGoogle(): Promise<SignInResult> {
  // Lo que se cierre de ahora en adelante ya no es lo que se pidió antes.
  doneSigningOut();
  const response = await askGoogle();
  if (response.type === 'cancelled') return 'cancelled';

  const token = response.data.idToken;
  if (!token) throw new AuthError('Google no devolvió un token');

  const { error } = await supabase.auth.signInWithIdToken({ provider: 'google', token });
  if (error) throw error;
  return 'signed-in';
}

/** Cierra este celular, no los demás de la misma persona. */
export async function signOut(): Promise<void> {
  // Si Google falla, igual se sale: solo implica que no vuelve a preguntar qué cuenta usar.
  startSigningOut();
  await GoogleSignin.signOut().catch(() => null);
  const { error } = await supabase.auth.signOut({ scope: 'local' });
  if (error) {
    doneSigningOut(); // sigue adentro: si después vence, tiene que avisar
    throw error;
  }
}
