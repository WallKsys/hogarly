import AsyncStorage from '@react-native-async-storage/async-storage';
import { AuthRetryableFetchError } from '@supabase/supabase-js';
import { createContext, use, useCallback, useEffect, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';
import { doneSigningOut, signingOut } from '@/lib/intent';
import { sessionStorageKey } from '@/lib/sessionKey';
import { supabase } from '@/lib/supabase';

/** `offline`: sin red y sin una sesión guardada que leer. `expired`: dejó de servir sin que nadie la cerrara. */
export type SessionStatus = 'loading' | 'signed-out' | 'signed-in' | 'offline' | 'expired';
type SessionState = { status: SessionStatus; userId: string | null };
export type Session = SessionState & { retry: () => Promise<void> };

const LOADING: SessionState = { status: 'loading', userId: null };
const SessionContext = createContext<Session>({ ...LOADING, retry: async () => {} });

/** Quién tenía la sesión guardada en el celular, aunque el token ya haya vencido. */
async function storedUserId(): Promise<string | null> {
  try {
    const raw = await AsyncStorage.getItem(sessionStorageKey(process.env.EXPO_PUBLIC_SUPABASE_URL ?? ''));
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
    } else if (error) {
      setSession({ status: 'expired', userId: null });
    } else {
      setSession((previous) => (previous.status === 'expired' ? previous : { status: 'signed-out', userId: null }));
    }
  }, []);

  useEffect(() => {
    // Se lee antes de que Supabase la borre: al abrir con una sesión que ya no sirve, así se sabe que había una.
    const before = storedUserId();
    const { data } = supabase.auth.onAuthStateChange((event, current) => {
      if (current) {
        doneSigningOut();
        setSession({ status: 'signed-in', userId: current.user.id });
      }
      // Sin red y con el token vencido, Supabase también informa una sesión nula: se pregunta por qué.
      // Afuera de este aviso, porque el cliente de Supabase no admite llamadas desde adentro.
      else if (event === 'INITIAL_SESSION') setTimeout(() => void retry(), 0);
      else if (signingOut()) setSession({ status: 'signed-out', userId: null });
      else {
        const expired: SessionState = { status: 'expired', userId: null };
        setSession((previous) => (previous.status === 'signed-in' || previous.status === 'expired' ? expired : { status: 'signed-out', userId: null }));
        void before.then((id) => { if (id !== null) setSession((now) => (now.status === 'signed-out' ? expired : now)); });
      }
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
