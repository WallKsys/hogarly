import { focusManager, MutationCache, QueryCache, QueryClient, useQuery, useQueryClient } from '@tanstack/react-query';
import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client';
import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';
import { checkSessionIfRejected } from '@/features/auth/checkSession';
import { SessionExpired } from '@/features/auth/SessionExpired';
import { SignOutButton } from '@/features/auth/SignOutButton';
import { startErrorReporting } from '@/features/diagnostics/start';
import { rememberStoredSession, SessionProvider, useSession } from '@/features/auth/SessionProvider';
import { nextRoute, type Invitations } from '@/features/household/nextRoute';
import { Invited } from '@/features/invitations/Invited';
import { SearchInvitationsContext, useMyInvitations } from '@/features/invitations/useMyInvitations';
import { rereadIfNoHousehold, useMyHousehold } from '@/features/household/useMyHousehold';
import { fetchMyProfile, myProfileKey } from '@/features/members/api';
import { useNotifications } from '@/features/notifications/useNotifications';
import { es } from '@/i18n/es';
import { doneLeavingHousehold, leavingHousehold } from '@/lib/intent';
import { useHouseholdChanges } from '@/lib/realtime';
import { OutboxProvider } from '@/features/outbox/OutboxProvider';
import { CACHE_MAX_AGE, clearCache, persistOptions } from '@/offline/persist';
import { Button, Help, Screen, Spinner } from '@/ui/controls';
import { Crashed, guardScreen } from '@/ui/Crashed';
import { Problem } from '@/ui/Problem';
import { useTheme } from '@/ui/theme';
import { NoticeHost } from '@/ui/notice';
import { loadTheme } from '@/ui/themeChoice';

rememberStoredSession();

startErrorReporting();

/** Si algo falla al dibujar, en vez de cerrarse la app. */
export const ErrorBoundary = Crashed;

const SLOW_MS = 3000;
const RETRY_FEEDBACK_MS = 1000;

function Splash({ slow }: { slow: ReactNode }) {
  const [isSlow, setIsSlow] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setIsSlow(true), SLOW_MS);
    return () => clearTimeout(timer);
  }, []);
  return isSlow ? slow : <Screen title={es.appName}><Spinner /></Screen>;
}

function Retry({ onRetry }: { onRetry: () => Promise<unknown> }) {
  const [busy, setBusy] = useState(false);

  // Sin red la respuesta es inmediata: la pausa deja ver que se intentó.
  async function retry() {
    setBusy(true);
    await Promise.allSettled([onRetry(), new Promise((resolve) => setTimeout(resolve, RETRY_FEEDBACK_MS))]);
    setBusy(false);
  }

  return (
    <Screen title={es.offline.title}>
      <Help>{es.offline.detail}</Help>
      <Button label={busy ? es.offline.retrying : es.offline.retry} disabled={busy} onPress={() => void retry()} />
      <SignOutButton />
    </Screen>
  );
}

function Routes() {
  const queryClient = useQueryClient();
  const session = useSession();
  const membership = useMyHousehold(session.userId);
  useHouseholdChanges(membership.status === 'ready' ? membership.householdId : null);
  const withoutHousehold = membership.status === 'ready' && membership.householdId === null;
  const [createMine, setCreateMine] = useState(false);
  const invitations = useMyInvitations(session.userId, withoutHousehold, createMine);
  const route = nextRoute(session.status, membership, invitationState());
  const profile = useQuery({
    queryKey: myProfileKey(session.userId),
    queryFn: () => fetchMyProfile(session.userId ?? ''),
    enabled: route === 'home' && session.userId !== null,
  });
  useNotifications({
    userId: session.userId,
    enabled: profile.data?.notifications === true,
    canNavigate: route === 'home',
  });

  // Tenía hogar y dejó de tenerlo sin pedirlo: se dice antes de ofrecer otro.
  const household = membership.status === 'ready' ? membership.householdId : undefined;
  const [seen, setSeen] = useState<{ userId: string | null; householdId: string } | null>(null);
  const [removed, setRemoved] = useState(false);
  if (household && (seen?.householdId !== household || seen.userId !== session.userId)) {
    setSeen({ userId: session.userId, householdId: household });
    setRemoved(false);
  }
  if (household === null && seen !== null) {
    setSeen(null);
    setRemoved(seen.userId === session.userId && !leavingHousehold());
  }
  useEffect(() => {
    if (household === null) doneLeavingHousehold();
  }, [household]);

  function invitationState(): Invitations {
    if (invitations.data) return invitations.data.length > 0 && !createMine ? 'some' : 'none';
    return invitations.isError && !invitations.isFetching ? 'error' : 'loading';
  }

  // Lo leído por una persona no queda en memoria para la siguiente.
  useEffect(() => {
    // La cola sin enviar no se toca: solo la borra cerrar sesión a propósito.
    if (session.status === 'signed-out' || session.status === 'expired') {
      queryClient.clear();
      void clearCache();
    }
  }, [session.status, queryClient]);

  // "Crear el mío" vale para esta vez: al entrar a un hogar o salir de la cuenta se olvida.
  useEffect(() => {
    if (route === 'home' || route === 'sign-in') setCreateMine(false);
  }, [route]);

  function searchInvitations() {
    setCreateMine(false);
    void invitations.refetch();
  }

  const retryMissing = withoutHousehold ? () => invitations.refetch() : membership.retry;
  const retry = <Retry onRetry={session.status === 'signed-in' ? retryMissing : session.retry} />;
  if (route === 'splash') return <Splash slow={retry} />;
  if (route === 'retry') return retry;
  if (route === 'expired') return <SessionExpired />;
  if (removed && household === null) {
    return <Problem title={es.problem.removedTitle} detail={es.problem.removedDetail} label={es.problem.carryOn} onPress={() => setRemoved(false)} />;
  }
  if (route === 'invited') {
    return <Invited userId={session.userId} invitations={invitations.data ?? []} onCreateMine={() => setCreateMine(true)} />;
  }
  return (
    <SearchInvitationsContext value={searchInvitations}>
      <Stack screenOptions={{ headerShown: false }} screenLayout={guardScreen}>
        <Stack.Protected guard={route === 'home'}>
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="configuracion" />
          <Stack.Screen name="buscar" />
          <Stack.Screen name="carga/index" />
          <Stack.Screen name="fijo/[id]" />
          <Stack.Screen name="fijo/confirmar/[id]" />
          <Stack.Screen name="gasto/[id]" />
          <Stack.Screen name="no-enviados" />
          <Stack.Screen name="saldos/[otherId]" />
        </Stack.Protected>
        <Stack.Protected guard={route === 'onboarding'}>
          <Stack.Screen name="(onboarding)" />
        </Stack.Protected>
        <Stack.Protected guard={route === 'sign-in'}>
          <Stack.Screen name="(auth)/ingresar" />
        </Stack.Protected>
      </Stack>
    </SearchInvitationsContext>
  );
}

/** Los colores de la navegación: sin esto, en oscuro las transiciones destellan en blanco. */
function Themed({ children }: { children: ReactNode }) {
  const { colors, dark } = useTheme();
  const base = dark ? DarkTheme : DefaultTheme;
  const theme = {
    ...base,
    colors: { ...base.colors, primary: colors.accent, background: colors.bg, card: colors.card, text: colors.text, border: colors.line },
  };
  return <ThemeProvider value={theme}>{children}</ThemeProvider>;
}

function newQueryClient(): QueryClient {
  const failed = (error: unknown) => {
    rereadIfNoHousehold(client, error);
    checkSessionIfRejected(error);
  };
  const client: QueryClient = new QueryClient({
    // La lectura guardada en el celular vive 7 días: en memoria tiene que aguantar lo mismo.
    defaultOptions: { queries: { retry: false, gcTime: CACHE_MAX_AGE } },
    queryCache: new QueryCache({ onError: failed }),
    mutationCache: new MutationCache({ onError: failed }),
  });
  return client;
}

export default function RootLayout() {
  const [queryClient] = useState(newQueryClient);

  // El tema elegido se aplica antes de dibujar, para que no se vea primero el del celular.
  const [themeReady, setThemeReady] = useState(false);
  useEffect(() => {
    void loadTheme().finally(() => setThemeReady(true));
  }, []);

  // Al volver a la app se releen los datos.
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => focusManager.setFocused(state === 'active'));
    return () => subscription.remove();
  }, []);

  if (!themeReady) return null;
  return (
    <PersistQueryClientProvider client={queryClient} persistOptions={persistOptions}>
      <SessionProvider>
        <OutboxProvider>
          <StatusBar style="auto" />
          <Themed>
            <Routes />
            <NoticeHost />
          </Themed>
        </OutboxProvider>
      </SessionProvider>
    </PersistQueryClientProvider>
  );
}
