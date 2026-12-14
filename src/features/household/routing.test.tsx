import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { AppState, StyleSheet, Text } from 'react-native';
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import { renderRouter } from 'expo-router/testing-library';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Appearance } from 'react-native';
import RootLayout, { ErrorBoundary } from '../../../app/_layout';
import { clearCache } from '@/offline/persist';
import SignIn from '../../../app/(auth)/ingresar';
import OnboardingLayout from '../../../app/(onboarding)/_layout';
import Hogar from '../../../app/(onboarding)/hogar';
import Miembros from '../../../app/(onboarding)/miembros';
import Periodo from '../../../app/(onboarding)/periodo';
import TabsLayout from '../../../app/(tabs)/_layout';
import Home from '../../../app/(tabs)/index';
import SaldosTab from '../../../app/(tabs)/saldos';
import SettingsLayout from '../../../app/configuracion/_layout';
import Settings from '../../../app/configuracion/index';
import Medios from '../../../app/configuracion/medios';
import NuevoMedio from '../../../app/configuracion/medio/nuevo';
import { signInWithGoogle, signOut } from '@/features/auth/api';
import { useSession } from '@/features/auth/SessionProvider';
import { createHousehold, fetchMyHouseholdId } from '@/features/household/api';
import { fetchHouseholdInfo, type HouseholdInfo } from '@/features/expenses/api';
import { fetchSettlement } from '@/features/household/settlement';
import { wasTourSeen } from '@/features/help/tourSeen';
import { tour } from '@/i18n/tour';
import { acceptInvitation, fetchMyInvitations } from '@/features/invitations/api';
import { fetchMembers } from '@/features/members/api';
import { fetchMethods, type Method } from '@/features/payment-methods/api';
import { es } from '@/i18n/es';
import { ApiError } from '@/lib/api';
import { doneLeavingHousehold, startLeavingHousehold } from '@/lib/intent';
import { Crashed } from '@/ui/Crashed';

jest.mock('@/lib/supabase', () => ({ supabase: {} }));
// La guía inicial tiene sus pruebas: acá ya se vio.
jest.mock('@/features/help/tourSeen', () => ({ wasTourSeen: jest.fn(async () => true), markTourSeen: async () => {} }));
jest.mock('@/lib/realtime', () => ({ useHouseholdChanges: jest.fn() }));
// La lectura guardada en el celular no se prueba acá: cada prueba arranca sin nada y no deja nada para la siguiente.
jest.mock('@/offline/persist', () => {
  const actual = jest.requireActual('@/offline/persist');
  const persister = { persistClient: async () => {}, restoreClient: async () => undefined, removeClient: async () => {} };
  return { ...actual, persistOptions: { ...actual.persistOptions, persister }, clearCache: jest.fn(async () => {}) };
});
jest.mock('@/features/auth/api', () => ({ signInWithGoogle: jest.fn(), signOut: jest.fn() }));
jest.mock('@/features/auth/SessionProvider', () => ({
  SessionProvider: ({ children }: { children: unknown }) => children,
  useSession: jest.fn(),
  rememberStoredSession: jest.fn(),
}));
jest.mock('@/features/members/api', () => ({ ...jest.requireActual('@/features/members/api'), fetchMembers: jest.fn(async () => ({ name: 'Casa', basis: 'equal', splitVersion: 1, members: [] })) }));
jest.mock('@/features/invitations/api', () => ({ ...jest.requireActual('@/features/invitations/api'), fetchMyInvitations: jest.fn(), acceptInvitation: jest.fn() }));
jest.mock('@/features/household/period', () => ({
  ...jest.requireActual('@/features/household/period'),
  fetchPeriodSettings: jest.fn(async () => ({ rule: { kind: 'day_of_month', day: 25 }, today: '2026-12-02', currentEndsOn: '2026-12-24' })),
}));
jest.mock('@/features/payment-methods/api', () => ({ ...jest.requireActual('@/features/payment-methods/api'), fetchMethods: jest.fn() }));
jest.mock('@/features/household/settlement', () => ({ ...jest.requireActual('@/features/household/settlement'), fetchSettlement: jest.fn() }));
jest.mock('@/features/household/api', () => ({ fetchMyHouseholdId: jest.fn(), createHousehold: jest.fn() }));
jest.mock('@/features/expenses/api', () => ({ ...jest.requireActual('@/features/expenses/api'), fetchHouseholdInfo: jest.fn() }));

const household = (name: string): HouseholdInfo => ({
  name, currencyCode: 'ARS', exponent: 2, today: '2026-12-02', period: { startsOn: '2026-11-25', endsOn: '2026-12-24' },
});
const session = jest.mocked(useSession);
const householdId = jest.mocked(fetchMyHouseholdId);
const invitations = jest.mocked(fetchMyInvitations);
const fromAna = { id: 'i1', householdName: 'Casa de Ana', invitedBy: 'Ana' };

const Detail = () => <Text>detalle de un gasto</Text>;

async function open(initialUrl = '/') {
  await renderRouter({
    _layout: RootLayout,
    '(auth)/ingresar': SignIn,
    '(onboarding)/_layout': OnboardingLayout,
    '(onboarding)/hogar': Hogar,
    '(onboarding)/miembros': Miembros,
    '(onboarding)/periodo': Periodo,
    '(tabs)/_layout': TabsLayout,
    '(tabs)/index': Home,
    '(tabs)/saldos': SaldosTab,
    '(tabs)/gastos': () => null,
    '(tabs)/analisis': () => null,
    '(tabs)/nuevo': () => null,
    'carga/index': () => null,
    'configuracion/_layout': SettingsLayout,
    'configuracion/index': Settings,
    'configuracion/medios': Medios,
    'configuracion/medio/nuevo': NuevoMedio,
    'gasto/[id]': Detail,
  }, { initialUrl });
  await act(async () => {});
}

// La caché de consultas deja temporizadores de 5 minutos, que con reloj real no dejan terminar a Jest.
beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  session.mockReturnValue({ status: 'signed-in', userId: 'u1', retry: async () => {} });
  invitations.mockResolvedValue([]);
  jest.mocked(fetchSettlement).mockResolvedValue(true);
  jest.mocked(fetchMethods).mockResolvedValue([]);
  jest.mocked(fetchMembers).mockResolvedValue({ name: 'Casa', basis: 'equal', splitVersion: 1, members: [] });
  jest.mocked(fetchHouseholdInfo).mockResolvedValue(household('Casa de prueba'));
});

test('al arrancar aplica el tema guardado', async () => {
  const apply = jest.spyOn(Appearance, 'setColorScheme').mockImplementation(() => {});
  await AsyncStorage.setItem('hogarly-theme', 'dark');
  session.mockReturnValue({ status: 'signed-out', userId: null, retry: async () => {} });
  await open();
  expect(await screen.findByText(es.signIn.button)).toBeTruthy();
  expect(apply).toHaveBeenCalledWith('dark');
  apply.mockRestore();
});

test('no dibuja nada antes de leer el tema', async () => {
  // La primera lectura al arrancar es la del tema.
  jest.mocked(AsyncStorage.getItem).mockImplementationOnce(() => new Promise(() => {}));
  session.mockReturnValue({ status: 'signed-out', userId: null, retry: async () => {} });
  await open();
  expect(screen.queryByText(es.signIn.button)).toBeNull();
});

test('sin sesión se ve el ingreso', async () => {
  session.mockReturnValue({ status: 'signed-out', userId: null, retry: async () => {} });
  await open();
  expect(await screen.findByText(es.signIn.button)).toBeTruthy();
});

test('al quedar sin sesión se borra la lectura guardada en el celular', async () => {
  session.mockReturnValue({ status: 'signed-out', userId: null, retry: async () => {} });
  await open();
  await screen.findByText(es.signIn.button);
  await waitFor(() => expect(clearCache).toHaveBeenCalled());
});

test('el alta dice que la moneda se puede cambiar después', async () => {
  householdId.mockResolvedValue(null);
  await open();
  expect(await screen.findByText('Código de tres letras. Se sugiere al cargar. Se puede cambiar después.')).toBeTruthy();
});

test('sin hogar se ve la creación', async () => {
  householdId.mockResolvedValue(null);
  await open();
  expect(await screen.findByText(es.onboarding.householdTitle)).toBeTruthy();
});

test('con hogar se ve el inicio', async () => {
  householdId.mockResolvedValue('h1');
  await open();
  expect(await screen.findByText('Casa de prueba')).toBeTruthy();
});

test('la pestaña Saldos aparece si el hogar divide gastos', async () => {
  householdId.mockResolvedValue('h1');
  await open();
  expect(await screen.findByText(es.balances.tab)).toBeTruthy();
});

test('la primera vez que se llega a Inicio se abre la guía', async () => {
  session.mockReturnValue({ status: 'signed-in', userId: 'u1', retry: async () => {} });
  householdId.mockResolvedValue('h1');
  jest.mocked(wasTourSeen).mockResolvedValueOnce(false);
  jest.mocked(fetchSettlement).mockResolvedValue(true);
  jest.mocked(fetchMembers).mockResolvedValueOnce({ name: 'Casa', basis: 'equal', splitVersion: 1, members: [{ id: 'm1', name: 'Ana', kind: 'person', userId: 'u1', role: 'admin', guardianId: null, weight: 1 }] });
  await open();
  expect(await screen.findByRole('header', { name: tour[0]!.title })).toBeTruthy();
});

test('la barra ofrece Cargar al centro (Inicio · Gastos · Cargar · Saldos · Análisis) y abre la carga', async () => {
  householdId.mockResolvedValue('h1');
  await open();
  await screen.findByText(es.balances.tab);
  // El control de arrastrar viaja como propiedad de la lista y no se puede serializar.
  const bar = JSON.stringify(screen.toJSON(), (key, value) => (key === 'refreshControl' ? undefined : value));
  const order = [es.home.tab, es.expenses.tab, es.nav.load, es.balances.tab, es.analysis.tab].map((label) => bar.lastIndexOf(`"${label}"`));
  expect(order.every((pos, i) => pos > -1 && (i === 0 || pos > order[i - 1]!))).toBe(true);
  await fireEvent.press(screen.getByRole('button', { name: es.nav.load }));
  expect(screen).toHavePathname('/carga');
});

test('con "Dividir gastos y saldos" apagado no hay pestaña Saldos', async () => {
  householdId.mockResolvedValue('h1');
  jest.mocked(fetchSettlement).mockResolvedValue(false);
  await open();
  await screen.findByText('Casa de prueba');
  await waitFor(() => expect(fetchSettlement).toHaveBeenCalled());
  expect(screen.queryByText(es.balances.tab)).toBeNull();
  expect(screen.getByText(es.nav.load)).toBeTruthy();
});

test('si api responde que ya no hay hogar (lo sacaron), relee el hogar y lleva a la pantalla sin hogar', async () => {
  let removed = false;
  householdId.mockImplementation(async () => (removed ? null : 'h1'));
  jest.mocked(fetchHouseholdInfo).mockImplementation(async () => {
    removed = true;
    throw new ApiError('no_household');
  });
  await open();
  await press(es.problem.carryOn);
  expect(await screen.findByText(es.onboarding.householdTitle)).toBeTruthy();
});

test('sin red se ve el reintento, nunca la creación', async () => {
  session.mockReturnValue({ status: 'offline', userId: null, retry: async () => {} });
  await open();
  expect(await screen.findByText(es.offline.retry)).toBeTruthy();
  expect(screen.queryByText(es.onboarding.householdTitle)).toBeNull();
});

test('crear el hogar recorre los tres pasos y llega al inicio', async () => {
  householdId.mockResolvedValue(null);
  jest.mocked(createHousehold).mockImplementation(async () => {
    householdId.mockResolvedValue('h1');
    return 'h1';
  });
  await open();
  const press = async (name: string) => fireEvent.press(await screen.findByRole('button', { name }));

  await press(es.onboarding.next);
  expect(await screen.findByText(es.errors.name)).toBeTruthy();

  await fireEvent.changeText(screen.getByLabelText(es.onboarding.name), 'Casa');
  await fireEvent.changeText(screen.getByLabelText(es.onboarding.displayName), 'Ana');
  await fireEvent.changeText(screen.getByLabelText(es.onboarding.currency), 'ars');
  await press(es.onboarding.next);
  await screen.findByText(es.onboarding.periodHelp);
  await fireEvent.press(screen.getByRole('radio', { name: '25' }));
  await press(es.onboarding.next);
  await press(es.onboarding.addMember);
  await fireEvent.changeText(await screen.findByLabelText(es.onboarding.memberName), 'Abuela');
  await press(es.onboarding.create);

  expect(await screen.findByText('Casa de prueba')).toBeTruthy();
  expect(jest.mocked(createHousehold).mock.calls[0]?.[0]).toMatchObject({
    name: 'Casa', displayName: 'Ana', currencyCode: 'ARS', periodRule: { kind: 'day_of_month', day: 25 },
    basis: 'equal', myValue: 1, unconnected: [{ displayName: 'Abuela', value: 1 }],
  });
});

test('quien entró con otra cuenta puede salir desde la creación', async () => {
  householdId.mockResolvedValue(null);
  jest.mocked(signOut).mockResolvedValue();
  await open();
  await fireEvent.press(await screen.findByRole('button', { name: es.home.signOut }));
  expect(signOut).toHaveBeenCalled();
});

test('también puede salir desde el reintento', async () => {
  session.mockReturnValue({ status: 'offline', userId: null, retry: async () => {} });
  await open();
  expect(await screen.findByRole('button', { name: es.home.signOut })).toBeTruthy();
});

test('si la espera se alarga, ofrece reintentar', async () => {
  session.mockReturnValue({ status: 'loading', userId: null, retry: async () => {} });
  await open();
  expect(screen.queryByText(es.offline.retry)).toBeNull();
  await act(async () => jest.advanceTimersByTime(3000));
  expect(screen.getByText(es.offline.retry)).toBeTruthy();
});

test('al reintentar se ve que está trabajando', async () => {
  const retry = jest.fn(async () => {});
  session.mockReturnValue({ status: 'offline', userId: null, retry });
  await open();
  await fireEvent.press(await screen.findByRole('button', { name: es.offline.retry }));
  expect(retry).toHaveBeenCalled();
  expect(screen.getByRole('button', { name: es.offline.retrying })).toBeDisabled();
});

test('si falla la lectura del hogar, se ve el reintento y no la creación', async () => {
  householdId.mockRejectedValue(new Error('Network request failed'));
  await open();
  expect(await screen.findByText(es.offline.retry)).toBeTruthy();
  expect(screen.queryByText(es.onboarding.householdTitle)).toBeNull();
});

const press = async (name: string) => fireEvent.press(await screen.findByRole('button', { name }));

async function goToMembers() {
  householdId.mockResolvedValue(null);
  await open();
  await fireEvent.changeText(await screen.findByLabelText(es.onboarding.name), 'Casa');
  await fireEvent.changeText(screen.getByLabelText(es.onboarding.displayName), 'Ana');
  await fireEvent.changeText(screen.getByLabelText(es.onboarding.currency), 'ARS');
  await press(es.onboarding.next);
  await screen.findByText(es.onboarding.periodHelp);
  await press(es.onboarding.next);
  await screen.findByRole('button', { name: es.onboarding.create });
}

async function returnToApp() {
  const handlers = jest.mocked(AppState.addEventListener).mock.calls.map(([, handler]) => handler);
  await act(async () => handlers.forEach((handler) => handler('background')));
  await act(async () => handlers.forEach((handler) => handler('active')));
}

test('un miembro sin nombre explica por qué no se puede crear', async () => {
  await goToMembers();
  await press(es.onboarding.addMember);
  expect(await screen.findByText(es.errors.members)).toBeTruthy();
  expect(screen.getByRole('button', { name: es.onboarding.create })).toBeDisabled();
});

test('si falla la creación, se avisa y se puede reintentar', async () => {
  jest.mocked(createHousehold).mockRejectedValue(new Error('Network request failed'));
  await goToMembers();
  await press(es.onboarding.create);
  expect(await screen.findByText(es.onboarding.failed)).toBeTruthy();
  expect(screen.getByRole('button', { name: es.onboarding.create })).toBeEnabled();
  // Pudo haberse creado y perderse la respuesta: el reintento manda el mismo id.
  await press(es.onboarding.create);
  await screen.findByText(es.onboarding.failed);
  const [first, second] = jest.mocked(createHousehold).mock.calls.map(([draft]) => draft.id);
  expect(first).toMatch(/^[0-9a-f-]{36}$/);
  expect(second).toBe(first);
});

test('al volver a la app, el inicio se actualiza', async () => {
  householdId.mockResolvedValue('h1');
  await open();
  await screen.findByText('Casa de prueba');
  const before = jest.mocked(fetchHouseholdInfo).mock.calls.length;
  await returnToApp();
  expect(jest.mocked(fetchHouseholdInfo).mock.calls.length).toBeGreaterThan(before);
});

test('una lectura vieja que llega tarde no saca del hogar recién creado', async () => {
  jest.mocked(createHousehold).mockImplementation(async () => {
    householdId.mockResolvedValue('h1');
    return 'h1';
  });
  await goToMembers();
  let late: (id: null) => void = () => {};
  householdId.mockReturnValueOnce(new Promise((resolve) => { late = resolve; }));
  await returnToApp();
  await press(es.onboarding.create);
  await act(async () => late(null));
  expect(await screen.findByText('Casa de prueba')).toBeTruthy();
});

test('una persona sola no elige reparto y puede crear el hogar', async () => {
  await goToMembers();
  expect(screen.queryByRole('radio', { name: es.split.percentage })).toBeNull();
  expect(screen.getByText(es.split.alone)).toBeTruthy();
  expect(screen.getByRole('button', { name: es.onboarding.create })).toBeEnabled();
});

test('si quita a los demás con un porcentaje a medias, queda sola y se crea en partes iguales', async () => {
  jest.mocked(createHousehold).mockResolvedValue('h1');
  await goToMembers();
  await press(es.onboarding.addMember);
  await fireEvent.changeText(await screen.findByLabelText(es.onboarding.memberName), 'Abuela');
  await fireEvent.press(screen.getByRole('radio', { name: es.split.percentage }));
  await fireEvent.changeText(screen.getByLabelText('Ana %'), '60');
  expect(screen.getByText('Falta 40 %')).toBeTruthy();
  await press(es.onboarding.removeMember);
  await press(es.onboarding.create);
  expect(jest.mocked(createHousehold).mock.calls[0]?.[0]).toMatchObject({ basis: 'equal', myValue: 1, unconnected: [] });
});

test('desde el inicio se llega a la configuración', async () => {
  householdId.mockResolvedValue('h1');
  await open();
  await fireEvent.press(await screen.findByLabelText(es.settings.title));
  expect(await screen.findByRole('button', { name: es.settings.profile })).toBeTruthy();
});

test('sin hogar y con invitación, se ve quién invita y se puede entrar', async () => {
  householdId.mockResolvedValue(null);
  invitations.mockResolvedValue([fromAna]);
  jest.mocked(acceptInvitation).mockImplementation(async () => {
    householdId.mockResolvedValue('h1');
    return 'h1';
  });
  await open();
  expect(await screen.findByText(es.invitations.from('Ana', 'Casa de Ana'))).toBeTruthy();
  await press(es.invitations.accept);
  expect(jest.mocked(acceptInvitation).mock.calls[0]?.[0]).toBe('i1');
  expect(await screen.findByText('Casa de prueba')).toBeTruthy();
});

test('con invitación también puede crear el suyo', async () => {
  householdId.mockResolvedValue(null);
  invitations.mockResolvedValue([fromAna]);
  await open();
  await press(es.invitations.createMine);
  expect(await screen.findByText(es.onboarding.householdTitle)).toBeTruthy();
});

test('una invitación que ya no sirve se avisa y no rompe', async () => {
  householdId.mockResolvedValue(null);
  invitations.mockResolvedValue([fromAna]);
  jest.mocked(acceptInvitation).mockRejectedValue(new ApiError('not_found'));
  await open();
  await press(es.invitations.accept);
  expect(await screen.findByText(es.invitations.acceptFailed)).toBeTruthy();
});

test('un error al consultar invitaciones es reintento, nunca la creación', async () => {
  householdId.mockResolvedValue(null);
  invitations.mockRejectedValue(new Error('Network request failed'));
  await open();
  expect(await screen.findByText(es.offline.retry)).toBeTruthy();
  expect(screen.queryByText(es.onboarding.householdTitle)).toBeNull();
});

test('mientras crea su hogar puede buscar una invitación nueva', async () => {
  householdId.mockResolvedValue(null);
  await open();
  await screen.findByText(es.onboarding.householdTitle);
  invitations.mockResolvedValue([fromAna]);
  await press(es.invitations.search);
  expect(await screen.findByText(es.invitations.from('Ana', 'Casa de Ana'))).toBeTruthy();
});

test('volver a la app no saca de la creación aunque haya una invitación nueva', async () => {
  householdId.mockResolvedValue(null);
  await open();
  await screen.findByText(es.onboarding.householdTitle);
  invitations.mockResolvedValue([fromAna]);
  await returnToApp();
  expect(screen.getByText(es.onboarding.householdTitle)).toBeTruthy();
});

test('al volver a la app, "Te invitaron" muestra la invitación vigente', async () => {
  householdId.mockResolvedValue(null);
  invitations.mockResolvedValue([fromAna]);
  await open();
  await screen.findByText(es.invitations.from('Ana', 'Casa de Ana'));
  invitations.mockResolvedValue([{ id: 'i2', householdName: 'Casa de Eva', invitedBy: 'Eva' }]);
  await returnToApp();
  await screen.findByText(es.invitations.from('Eva', 'Casa de Eva'));
  await press(es.invitations.accept);
  expect(jest.mocked(acceptInvitation).mock.calls[0]?.[0]).toBe('i2');
});

test('si falla entrar, se vuelven a leer las invitaciones', async () => {
  householdId.mockResolvedValue(null);
  invitations.mockResolvedValue([fromAna]);
  jest.mocked(acceptInvitation).mockRejectedValueOnce(new ApiError('not_found'));
  await open();
  await screen.findByText(es.invitations.from('Ana', 'Casa de Ana'));
  invitations.mockResolvedValue([{ ...fromAna, id: 'i2' }]);
  await press(es.invitations.accept);
  expect(await screen.findByText(es.invitations.acceptFailed)).toBeTruthy();
  await press(es.invitations.accept);
  expect(jest.mocked(acceptInvitation).mock.calls.map(([id]) => id)).toEqual(['i1', 'i2']);
});

test('a quien sacan del hogar le aparece la invitación nueva, no la que ya usó', async () => {
  householdId.mockResolvedValue(null);
  invitations.mockResolvedValue([fromAna]);
  jest.mocked(acceptInvitation).mockImplementation(async () => {
    householdId.mockResolvedValue('h1');
    return 'h1';
  });
  await open();
  await press(es.invitations.accept);
  await screen.findByText('Casa de prueba');
  householdId.mockResolvedValue(null);
  invitations.mockResolvedValue([{ id: 'i2', householdName: 'Casa de Eva', invitedBy: 'Eva' }]);
  await returnToApp();
  await press(es.problem.carryOn);
  expect(await screen.findByText(es.invitations.from('Eva', 'Casa de Eva'))).toBeTruthy();
  expect(screen.queryByText(es.invitations.from('Ana', 'Casa de Ana'))).toBeNull();
});

test('entrar a una pantalla no pide dos veces lo mismo', async () => {
  householdId.mockResolvedValue('h1');
  jest.mocked(fetchMembers).mockResolvedValue({
    name: 'Casa', basis: 'equal', splitVersion: 1,
    members: [{ id: 'm1', name: 'Ana', kind: 'person', userId: 'u1', role: 'admin', guardianId: null, weight: 1 }],
  });
  await open();
  await fireEvent.press(await screen.findByLabelText(es.settings.title));
  // Inicio ya los leyó para los resúmenes: lo que se cuenta es lo que pide entrar a la pantalla.
  jest.mocked(fetchMethods).mockClear();
  await press(es.methods.title);
  await screen.findByRole('button', { name: es.methods.add });
  expect(fetchMethods).toHaveBeenCalledTimes(1);
});

test('un nombre de hogar largo deja el engranaje a la vista', async () => {
  householdId.mockResolvedValue('h1');
  const name = 'La casa de la familia en el barrio norte';
  jest.mocked(fetchHouseholdInfo).mockResolvedValue(household(name));
  await open();
  const title = await screen.findByRole('header', { name });
  expect(StyleSheet.flatten(title.props.style)).toMatchObject({ flexShrink: 1 });
  expect(screen.getByLabelText(es.settings.title)).toBeTruthy();
});

test('la casilla de Cargar es más ancha que las otras, para que la pastilla no se corte', async () => {
  householdId.mockResolvedValue('h1');
  await open();
  await screen.findByText(es.balances.tab);
  // El ancho lo decide el envoltorio que pone la barra, no el botón.
  let node = screen.getByRole('button', { name: es.nav.load }).parent;
  const flexes: unknown[] = [];
  while (node) {
    flexes.push((StyleSheet.flatten(node.props.style) as { flex?: number } | undefined)?.flex);
    node = node.parent;
  }
  expect(flexes).toContain(1.3);
});

test('la app entera tiene pantalla de falla', () => {
  expect(ErrorBoundary).toBe(Crashed);
});

test('con la sesión vencida lo dice y deja volver a entrar', async () => {
  session.mockReturnValue({ status: 'expired', userId: null, retry: jest.fn() });
  await open();
  expect(screen.getByText(es.problem.expiredTitle)).toBeTruthy();
  await act(async () => fireEvent.press(screen.getByRole('button', { name: es.problem.signInAgain })));
  expect(signInWithGoogle).toHaveBeenCalledTimes(1);
});

// La primera lectura encuentra el hogar; la pantalla de Inicio choca con que ya no está y se relee.
const loseHousehold = () => {
  session.mockReturnValue({ status: 'signed-in', userId: 'u1', retry: jest.fn() });
  householdId.mockResolvedValueOnce('h1').mockResolvedValue(null);
  invitations.mockResolvedValue([]);
  jest.mocked(fetchHouseholdInfo).mockRejectedValue(new ApiError('no_household'));
};

test('si me sacan del hogar lo dice antes de ofrecer crear otro', async () => {
  doneLeavingHousehold();
  loseHousehold();
  await open();
  expect(await screen.findByText(es.problem.removedTitle)).toBeTruthy();
  await act(async () => fireEvent.press(screen.getByRole('button', { name: es.problem.carryOn })));
  expect(await screen.findByText(es.onboarding.householdTitle)).toBeTruthy();
  expect(screen.queryByText(es.problem.removedTitle)).toBeNull();
});

test('si salgo yo no hay ningún aviso', async () => {
  startLeavingHousehold();
  loseHousehold();
  await open();
  expect(await screen.findByText(es.onboarding.householdTitle)).toBeTruthy();
  expect(screen.queryByText(es.problem.removedTitle)).toBeNull();
});

test('un enlace a un gasto sin sesión muestra el ingreso', async () => {
  session.mockReturnValue({ status: 'signed-out', userId: null, retry: async () => {} });
  await open('/gasto/x');
  expect(screen.queryByText('detalle de un gasto')).toBeNull();
  expect(await screen.findByText(es.signIn.button)).toBeTruthy();
});

test('toda pantalla suelta está protegida', () => {
  const app = join(__dirname, '../../../app');
  const loose = readdirSync(app, { recursive: true, encoding: 'utf8' })
    .filter((file) => file.endsWith('.tsx') && !file.startsWith('(') && !file.startsWith('+') && !file.startsWith('configuracion') && !file.endsWith('_layout.tsx'))
    .map((file) => file.replace(/\.tsx$/, ''));
  const layout = readFileSync(join(app, '_layout.tsx'), 'utf8');
  expect(loose.length).toBeGreaterThan(0);
  expect(loose.filter((name) => !layout.includes(`name="${name}"`))).toEqual([]);
});
