import { AppState } from 'react-native';
import { act, fireEvent, screen } from '@testing-library/react-native';
import { router } from 'expo-router';
import { renderRouter } from 'expo-router/testing-library';
import RootLayout from '../../../app/_layout';
import SignIn from '../../../app/(auth)/ingresar';
import OnboardingLayout from '../../../app/(onboarding)/_layout';
import Hogar from '../../../app/(onboarding)/hogar';
import Miembros from '../../../app/(onboarding)/miembros';
import Periodo from '../../../app/(onboarding)/periodo';
import TabsLayout from '../../../app/(tabs)/_layout';
import Home from '../../../app/(tabs)/index';
import SettingsLayout from '../../../app/configuracion/_layout';
import Settings from '../../../app/configuracion/index';
import Medios from '../../../app/configuracion/medios';
import NuevoMedio from '../../../app/configuracion/medio/nuevo';
import { signOut } from '@/features/auth/api';
import { useSession } from '@/features/auth/SessionProvider';
import { createHousehold, fetchHouseholdSummary, fetchMyHouseholdId } from '@/features/household/api';
import { acceptInvitation, fetchMyInvitations } from '@/features/invitations/api';
import { fetchMembers } from '@/features/members/api';
import { fetchMethods, type Method } from '@/features/payment-methods/api';
import { es } from '@/i18n/es';

jest.mock('@/lib/supabase', () => ({ supabase: {} }));
jest.mock('@/features/auth/api', () => ({ signInWithGoogle: jest.fn(), signOut: jest.fn() }));
jest.mock('@/features/auth/SessionProvider', () => ({
  SessionProvider: ({ children }: { children: unknown }) => children,
  useSession: jest.fn(),
}));
jest.mock('@/features/members/api', () => ({ ...jest.requireActual('@/features/members/api'), fetchMembers: jest.fn(async () => ({ name: 'Casa', basis: 'equal', members: [] })) }));
jest.mock('@/features/invitations/api', () => ({ ...jest.requireActual('@/features/invitations/api'), fetchMyInvitations: jest.fn(), acceptInvitation: jest.fn() }));
jest.mock('@/features/household/period', () => ({
  ...jest.requireActual('@/features/household/period'),
  fetchPeriodSettings: jest.fn(async () => ({ rule: { kind: 'day_of_month', day: 25 }, today: '2026-12-02', currentEndsOn: null })),
}));
jest.mock('@/features/payment-methods/api', () => ({ ...jest.requireActual('@/features/payment-methods/api'), fetchMethods: jest.fn() }));
jest.mock('@/features/household/api', () => ({ fetchMyHouseholdId: jest.fn(), fetchHouseholdSummary: jest.fn(), createHousehold: jest.fn() }));

const session = jest.mocked(useSession);
const householdId = jest.mocked(fetchMyHouseholdId);
const invitations = jest.mocked(fetchMyInvitations);
const fromAna = { id: 'i1', householdName: 'Casa de Ana', invitedBy: 'Ana' };

async function open() {
  await renderRouter({
    _layout: RootLayout,
    '(auth)/ingresar': SignIn,
    '(onboarding)/_layout': OnboardingLayout,
    '(onboarding)/hogar': Hogar,
    '(onboarding)/miembros': Miembros,
    '(onboarding)/periodo': Periodo,
    '(tabs)/_layout': TabsLayout,
    '(tabs)/index': Home,
    'configuracion/_layout': SettingsLayout,
    'configuracion/index': Settings,
    'configuracion/medios': Medios,
    'configuracion/medio/nuevo': NuevoMedio,
  });
  await act(async () => {});
}

// La caché de consultas deja temporizadores de 5 minutos, que con reloj real no dejan terminar a Jest.
beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  session.mockReturnValue({ status: 'signed-in', userId: 'u1', retry: async () => {} });
  invitations.mockResolvedValue([]);
  jest.mocked(fetchMembers).mockResolvedValue({ name: 'Casa', basis: 'equal', members: [] });
  jest.mocked(fetchHouseholdSummary).mockResolvedValue({
    name: 'Casa de prueba', cycle: { starts_on: '2026-11-25', ends_on: '2026-12-24' }, members: [{ id: 'm1', display_name: 'Ana' }],
  });
});

test('sin sesión se ve el ingreso', async () => {
  session.mockReturnValue({ status: 'signed-out', userId: null, retry: async () => {} });
  await open();
  expect(await screen.findByText(es.signIn.button)).toBeTruthy();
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
});

test('al volver a la app, el inicio se actualiza', async () => {
  householdId.mockResolvedValue('h1');
  await open();
  await screen.findByText('Casa de prueba');
  const before = jest.mocked(fetchHouseholdSummary).mock.calls.length;
  await returnToApp();
  expect(jest.mocked(fetchHouseholdSummary).mock.calls.length).toBeGreaterThan(before);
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
  await press(es.settings.title);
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
  jest.mocked(acceptInvitation).mockRejectedValue({ code: 'P0002' });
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
  jest.mocked(acceptInvitation).mockRejectedValueOnce({ code: 'P0002' });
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
  expect(await screen.findByText(es.invitations.from('Eva', 'Casa de Eva'))).toBeTruthy();
  expect(screen.queryByText(es.invitations.from('Ana', 'Casa de Ana'))).toBeNull();
});

test('quien administra lo ve al abrir la app', async () => {
  householdId.mockResolvedValue('h1');
  jest.mocked(fetchMembers).mockResolvedValue({
    name: 'Casa', basis: 'equal', members: [{ id: 'm1', name: 'Ana', kind: 'person', userId: 'u1', role: 'admin', guardianId: null, weight: 1 }],
  });
  await open();
  expect(await screen.findByText(es.home.administers)).toBeTruthy();
});

test('al volver de Configuración, el inicio se actualiza', async () => {
  householdId.mockResolvedValue('h1');
  await open();
  await press(es.settings.title);
  await screen.findByRole('button', { name: es.settings.profile });
  jest.mocked(fetchHouseholdSummary).mockResolvedValue({
    name: 'Casa de prueba', cycle: { starts_on: '2026-11-25', ends_on: '2026-12-24' }, members: [{ id: 'm1', display_name: 'Anita' }],
  });
  await act(async () => router.back());
  expect(await screen.findByText('Anita')).toBeTruthy();
});

test('al volver atrás, una lista que quedó abierta se actualiza', async () => {
  const visa: Method = {
    id: 'visa', name: 'Visa', payerId: 'm1', splitMode: 'household_rule', assignedId: null, installments: false,
    closing: null, due: null, hasStatements: false, cards: [],
  };
  householdId.mockResolvedValue('h1');
  jest.mocked(fetchMembers).mockResolvedValue({
    name: 'Casa', basis: 'equal',
    members: [{ id: 'm1', name: 'Ana', kind: 'person', userId: 'u1', role: 'admin', guardianId: null, weight: 1 }],
  });
  jest.mocked(fetchMethods).mockResolvedValue([visa]);
  await open();
  await press(es.settings.title);
  await press(es.methods.title);
  await press(es.methods.add);
  await screen.findByText(es.methods.newTitle);
  jest.mocked(fetchMethods).mockResolvedValue([visa, { ...visa, id: 'master', name: 'Master' }]);
  await act(async () => router.back());
  expect(await screen.findByText('Master')).toBeTruthy();
});

test('entrar a una pantalla no pide dos veces lo mismo', async () => {
  householdId.mockResolvedValue('h1');
  jest.mocked(fetchMembers).mockResolvedValue({
    name: 'Casa', basis: 'equal',
    members: [{ id: 'm1', name: 'Ana', kind: 'person', userId: 'u1', role: 'admin', guardianId: null, weight: 1 }],
  });
  jest.mocked(fetchMethods).mockResolvedValue([]);
  await open();
  await press(es.settings.title);
  await press(es.methods.title);
  await screen.findByRole('button', { name: es.methods.add });
  expect(fetchMethods).toHaveBeenCalledTimes(1);
});
