import { act, fireEvent, screen } from '@testing-library/react-native';
import { useSession } from '@/features/auth/SessionProvider';
import { TourGate, TourRow } from '@/features/help/TourGate';
import { markTourSeen, wasTourSeen } from '@/features/help/tourSeen';
import { fetchSettlement } from '@/features/household/settlement';
import { fetchMembers } from '@/features/members/api';
import { es } from '@/i18n/es';
import { tour } from '@/i18n/tour';
import { renderScreen } from '@/test/renderScreen';

jest.mock('@/lib/supabase', () => ({ supabase: {} }));
jest.mock('@/features/auth/SessionProvider', () => ({ useSession: jest.fn() }));
jest.mock('@/features/members/api', () => ({ ...jest.requireActual('@/features/members/api'), fetchMembers: jest.fn() }));
jest.mock('@/features/household/settlement', () => ({ ...jest.requireActual('@/features/household/settlement'), fetchSettlement: jest.fn() }));

const title = (id: string) => tour.find((c) => c.id === id)!.title;
const settle = async () => act(async () => { await jest.advanceTimersByTimeAsync(100); });
const press = async (name: string) => act(async () => fireEvent.press(screen.getByRole('button', { name })));
const household = (role: 'admin' | 'member') => ({
  name: 'Casa', basis: 'equal', splitVersion: 1, members: [{ id: 'm1', name: 'Ana', kind: 'person', userId: 'u1', role, guardianId: null, weight: 1 }],
}) as never;
const shown = () => screen.queryByRole('header', { name: title('hogar') }) !== null;

async function open(element = <TourGate />) {
  await renderScreen(() => element);
  await settle();
}
/** Pasa todas las tarjetas y devuelve sus títulos. */
async function walk() {
  const titles: string[] = [];
  for (;;) {
    titles.push(screen.getByRole('header').props.children as string);
    if (!screen.queryByRole('button', { name: es.tour.next })) return titles;
    await press(es.tour.next);
  }
}

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(useSession).mockReturnValue({ status: 'signed-in', userId: 'u1', retry: async () => {} });
  jest.mocked(fetchMembers).mockResolvedValue(household('admin'));
  jest.mocked(fetchSettlement).mockResolvedValue(true);
});

test('se abre la primera vez y no la segunda', async () => {
  await open();
  expect(shown()).toBe(true);
  await press(es.tour.skip);
  expect(shown()).toBe(false);
  await expect(wasTourSeen('u1')).resolves.toBe(true);
  await screen.unmount();
  await open();
  expect(shown()).toBe(false);
});

test('a quien administra un hogar con saldos le muestra las diez', async () => {
  await open();
  expect(await walk()).toEqual(tour.map((c) => c.title));
});

test('a quien fue invitado y no administra no le muestra armar el hogar', async () => {
  jest.mocked(fetchMembers).mockResolvedValue(household('member'));
  await open();
  expect(await walk()).not.toContain(title('armar'));
});

test.each([
  ['los saldos', () => jest.mocked(fetchSettlement).mockReturnValue(new Promise(() => {}))],
  ['el rol', () => jest.mocked(fetchMembers).mockReturnValue(new Promise(() => {}))],
] as const)('no se abre hasta saber %s', async (_name, hang) => {
  hang();
  await open();
  expect(shown()).toBe(false);
});

test('con error al leerlos no se abre ni se marca vista', async () => {
  jest.mocked(fetchSettlement).mockRejectedValue(new Error('sin señal'));
  await open();
  expect(shown()).toBe(false);
  await expect(wasTourSeen('u1')).resolves.toBe(false);
});

test('Ver la guía la abre aunque ya esté vista, y se puede volver a abrir', async () => {
  await markTourSeen('u1');
  await open(<TourRow />);
  expect(shown()).toBe(false);
  for (let i = 0; i < 2; i++) {
    await press(es.tour.again);
    await settle();
    expect(shown()).toBe(true);
    await press(es.nav.close);
    expect(shown()).toBe(false);
  }
});

test('si no se pueden leer los saldos, a pedido se muestra igual, sin esa tarjeta', async () => {
  jest.mocked(fetchSettlement).mockRejectedValue(new Error('sin señal'));
  await open(<TourRow />);
  await press(es.tour.again);
  await settle();
  expect(await walk()).not.toContain(title('saldos'));
});
