import { createContext, use, useEffect, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';
import { supabase } from '@/lib/supabase';

export type Session = { status: 'loading' | 'signed-out' | 'signed-in'; userId: string | null };

const SessionContext = createContext<Session>({ status: 'loading', userId: null });

export function useSession(): Session {
  return use(SessionContext);
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session>({ status: 'loading', userId: null });

  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((_event, current) =>
      setSession(current ? { status: 'signed-in', userId: current.user.id } : { status: 'signed-out', userId: null }),
    );
    return () => data.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    const follow = (state: string | null | undefined) =>
      state === 'active' ? supabase.auth.startAutoRefresh() : supabase.auth.stopAutoRefresh();
    void follow(AppState.currentState);
    const subscription = AppState.addEventListener('change', follow);
    return () => subscription.remove();
  }, []);

  return <SessionContext value={session}>{children}</SessionContext>;
}
