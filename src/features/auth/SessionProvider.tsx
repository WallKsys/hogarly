import { AuthRetryableFetchError } from '@supabase/supabase-js';
import { createContext, use, useCallback, useEffect, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';
import { supabase } from '@/lib/supabase';

/** `offline`: hay una sesión guardada, pero sin red no se pudo renovar. */
export type SessionStatus = 'loading' | 'signed-out' | 'signed-in' | 'offline';
type SessionState = { status: SessionStatus; userId: string | null };
export type Session = SessionState & { retry: () => Promise<void> };

const LOADING: SessionState = { status: 'loading', userId: null };
const SessionContext = createContext<Session>({ ...LOADING, retry: async () => {} });

export function useSession(): Session {
  return use(SessionContext);
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<SessionState>(LOADING);

  const retry = useCallback(async () => {
    const { data, error } = await supabase.auth.getSession();
    if (data.session) setSession({ status: 'signed-in', userId: data.session.user.id });
    else setSession({ status: error instanceof AuthRetryableFetchError ? 'offline' : 'signed-out', userId: null });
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
