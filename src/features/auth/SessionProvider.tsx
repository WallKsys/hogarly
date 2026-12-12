import AsyncStorage from '@react-native-async-storage/async-storage';
import { AuthRetryableFetchError } from '@supabase/supabase-js';
import { createContext, use, useCallback, useEffect, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';
import { supabase } from '@/lib/supabase';

/** `offline`: sin red y sin una sesión guardada que leer. */
export type SessionStatus = 'loading' | 'signed-out' | 'signed-in' | 'offline';
type SessionState = { status: SessionStatus; userId: string | null };
export type Session = SessionState & { retry: () => Promise<void> };

const LOADING: SessionState = { status: 'loading', userId: null };
const SessionContext = createContext<Session>({ ...LOADING, retry: async () => {} });

/**
 * Quién tenía la sesión guardada en el celular, aunque el token ya haya vencido. Con la misma clave
 * que usa el cliente de Supabase (`sb-<primer tramo del host>-auth-token`).
 */
async function storedUserId(): Promise<string | null> {
  try {
    const host = new URL(process.env.EXPO_PUBLIC_SUPABASE_URL ?? '').hostname;
    const raw = await AsyncStorage.getItem(`sb-${host.split('.')[0]}-auth-token`);
    const id = (JSON.parse(raw ?? 'null') as { user?: { id?: unknown } } | null)?.user?.id;
    return typeof id === 'string' ? id : null;
  } catch {
    return null;
  }
}

export function useSession(): Session {
  return use(SessionContext);
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<SessionState>(LOADING);

  const retry = useCallback(async () => {
    const { data, error } = await supabase.auth.getSession();
    if (data.session) {
      setSession({ status: 'signed-in', userId: data.session.user.id });
    } else if (error instanceof AuthRetryableFetchError) {
      // Sin red no se pudo renovar el token, pero la persona sigue siendo la misma: con su sesión guardada la app abre
      // (lo guardado en el celular y la cola de gastos funcionan) y el token se renueva solo cuando vuelve la señal.
      const userId = await storedUserId();
      setSession(userId ? { status: 'signed-in', userId } : { status: 'offline', userId: null });
    } else {
      setSession({ status: 'signed-out', userId: null });
    }
  }, []);

  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((event, current) => {
      if (current) setSession({ status: 'signed-in', userId: current.user.id });
      // Sin red y con el token vencido, Supabase también informa una sesión nula: se pregunta por qué.
      // Afuera de este aviso, porque el cliente de Supabase no admite llamadas desde adentro.
      else if (event === 'INITIAL_SESSION') setTimeout(() => void retry(), 0);
      else setSession({ status: 'signed-out', userId: null });
    });
    return () => data.subscription.unsubscribe();
  }, [retry]);

  useEffect(() => {
    const follow = (state: string | null | undefined) =>
      state === 'active' ? supabase.auth.startAutoRefresh() : supabase.auth.stopAutoRefresh();
    void follow(AppState.currentState);
    const subscription = AppState.addEventListener('change', follow);
    return () => subscription.remove();
  }, []);

  return <SessionContext value={{ ...session, retry }}>{children}</SessionContext>;
}
