import { act, fireEvent, screen, waitFor, within } from '@testing-library/react-native';
import { router } from 'expo-router';
import { Text } from 'react-native';
import { fetchBalances, fetchFormerMembers, fetchTransfers } from '@/features/balances/api';
import { Saldos } from '@/features/balances/Saldos';
import { useSession } from '@/features/auth/SessionProvider';
import { fetchPayments } from '@/features/payments/api';
import { fetchHouseholdInfo } from '@/features/expenses/api';
import { fetchMembers } from '@/features/members/api';
import { es } from '@/i18n/es';
import { renderScreen } from '@/test/renderScreen';

jest.mock('@/lib/supabase', () => ({ supabase: {} }));
jest.mock('@/features/auth/SessionProvider', () => ({ useSession: jest.fn() }));
jest.mock('@/features/balances/api', () => ({ ...jest.requireActual('@/features/balances/api'), fetchBalances: jest.fn(), fetchTransfers: jest.fn(), fetchFormerMembers: jest.fn() }));
jest.mock('@/features/expenses/api', () => ({ ...jest.requireActual('@/features/expenses/api'), fetchHouseholdInfo: jest.fn() }));
jest.mock('@/features/payments/api', () => ({ ...jest.requireActual('@/features/payments/api'), fetchPayments: jest.fn(async () => []) }));
jest.mock('@/features/members/api', () => ({ ...jest.requireActual('@/features/members/api'), fetchMembers: jest.fn() }));

const member = (id: string, name: string, over: Record<string, unknown> = {}) =>
  ({ id, name, kind: 'person', userId: null, role: 'member', guardianId: null, weight: 1, ...over });
const ANA = member('m-ana', 'Ana', { userId: 'u1', role: 'admin' });
const BETO = member('m-beto', 'Beto', { userId: 'u2' });
const CARO = member('m-caro', 'Caro', { userId: 'u3' });
const FONDO = member('m-fondo', 'Fondo', { kind: 'fund', guardianId: 'm-ana', weight: 0 });
const household = (members: unknown[]) => ({ name: 'Casa', basis: 'equal', splitVersion: 1, members });

// La cola de envíos termina de guardar en segundo plano: que no pise a la prueba siguiente.
afterEach(async () => { for (let i = 0; i < 50; i++) await Promise.resolve(); });

const open = () => renderScreen(Saldos, { 'saldos/[otherId]': () => <Text>detalle</Text>, otra: () => <Text>otra</Text> });

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(useSession).mockReturnValue({ status: 'signed-in', userId: 'u1', retry: async () => {} });
  jest.mocked(fetchHouseholdInfo).mockResolvedValue({
    currencyCode: 'ARS', exponent: 2, today: '2026-12-12', period: { startsOn: '2026-11-25', endsOn: '2026-12-24' },
  });
  jest.mocked(fetchMembers).mockResolvedValue(household([ANA, BETO, CARO]) as never);
  jest.mocked(fetchBalances).mockResolvedValue([]);
  jest.mocked(fetchTransfers).mockResolvedValue([]);
  jest.mocked(fetchFormerMembers).mockResolvedValue([]);
  jest.mocked(fetchPayments).mockResolvedValue([]);
});

test('muestra el título con el período y una deuda en cada sentido', async () => {
  jest.mocked(fetchBalances).mockResolvedValue([{ otherId: 'm-beto', owedMinor: -125050, currencyCode: 'ARS' }, { otherId: 'm-caro', owedMinor: 30000, currencyCode: 'ARS' }]);
  await open();
  expect(await screen.findByRole('button', { name: es.balances.owesYou('Beto', 'ARS 1.250,50') })).toBeTruthy();
  expect(screen.getByRole('button', { name: es.balances.youOwe('Caro', 'ARS 300,00') })).toBeTruthy();
  expect(screen.getByText(`${es.balances.title} · 25 nov 2026 – 24 dic 2026`)).toBeTruthy();
});

test('arriba aparecen los pagos que esperan mi confirmación', async () => {
  jest.mocked(fetchPayments).mockResolvedValue([{
    id: 'p1', fromId: 'm-beto', toId: 'm-ana', amountMinor: 5000, currencyCode: 'ARS', paidOn: '2026-12-10', note: null, status: 'pending', version: 1,
    rejectionNote: null, resolvedAt: null,
  }]);
  await open();
  expect(await screen.findByText(es.payments.line('Beto', 'Ana', 'ARS 50,00'))).toBeTruthy();
  expect(screen.getByRole('button', { name: es.payments.confirm(null) })).toBeTruthy();
});

test('el bloque muestra el neto de lo que veo', async () => {
  jest.mocked(fetchBalances).mockResolvedValue([{ otherId: 'm-beto', owedMinor: -125050, currencyCode: 'ARS' }, { otherId: 'm-caro', owedMinor: 30000, currencyCode: 'ARS' }]);
  await open();
  expect(await screen.findByRole('header', { name: es.balances.net.owed })).toBeTruthy();
  expect(screen.getByText('ARS 950,50')).toBeTruthy();
});

test('mirando a alguien a cargo, el bloque habla de esa persona', async () => {
  jest.mocked(fetchMembers).mockResolvedValue(household([ANA, BETO, CARO, FONDO]) as never);
  jest.mocked(fetchBalances).mockImplementation(async (id) => (id === 'm-fondo' ? [{ otherId: 'm-beto', owedMinor: -5000, currencyCode: 'ARS' }] : []));
  await open();
  await fireEvent.press(await screen.findByRole('radio', { name: 'Fondo' }));
  expect(await screen.findByRole('header', { name: es.balances.net.owedFor('Fondo') })).toBeTruthy();
  expect(screen.queryByRole('header', { name: es.balances.net.settled })).toBeNull();
});

test('sin deudas dice que está al día', async () => {
  await open();
  expect(await screen.findByText(es.balances.settled)).toBeTruthy();
});

test('sin deudas de todo el hogar no hay "Para saldar todo"', async () => {
  jest.mocked(fetchBalances).mockResolvedValue([{ otherId: 'm-beto', owedMinor: 100, currencyCode: 'ARS' }]);
  await open();
  await screen.findByRole('button', { name: es.balances.youOwe('Beto', 'ARS 1,00') });
  expect(screen.queryByText(es.balances.transfersTitle)).toBeNull();
});

test('con deudas del hogar muestra las transferencias con nombres', async () => {
  jest.mocked(fetchBalances).mockResolvedValue([{ otherId: 'm-beto', owedMinor: 100, currencyCode: 'ARS' }]);
  jest.mocked(fetchTransfers).mockResolvedValue([{ debtorId: 'm-beto', creditorId: 'm-caro', owedMinor: 5000, currencyCode: 'ARS' }, { debtorId: 'm-caro', creditorId: 'm-ana', owedMinor: 5000, currencyCode: 'ARS' }]);
  await open();
  expect(await screen.findByText(es.balances.transfersTitle)).toBeTruthy();
  // La cadena Beto → Caro → Ana se salda con una sola transferencia: Beto le paga a Ana.
  expect(screen.getByText(es.balances.transferLine('Beto', 'Ana', 'ARS 50,00'))).toBeTruthy();
});

test('quien no tiene a nadie a cargo no ve el selector', async () => {
  await open();
  await screen.findByText(es.balances.settled);
  expect(screen.queryByText(es.balances.forMember)).toBeNull();
});

test('un responsable elige el fondo y se piden los saldos del fondo, con su redacción', async () => {
  jest.mocked(fetchMembers).mockResolvedValue(household([ANA, BETO, CARO, FONDO]) as never);
  jest.mocked(fetchBalances).mockImplementation(async (id) => (id === 'm-fondo' ? [{ otherId: 'm-beto', owedMinor: -5000, currencyCode: 'ARS' }] : []));
  await open();
  await fireEvent.press(await screen.findByRole('radio', { name: 'Fondo' }));
  expect(await screen.findByRole('button', { name: es.balances.owes('Beto', 'Fondo', 'ARS 50,00') })).toBeTruthy();
  expect(fetchBalances).toHaveBeenCalledWith('m-fondo');
  expect(fetchBalances).toHaveBeenCalledWith(null);
});

test('una persona que ya no está en el hogar se muestra como ex miembro', async () => {
  jest.mocked(fetchBalances).mockResolvedValue([{ otherId: 'm-fuera', owedMinor: 700, currencyCode: 'ARS' }]);
  await open();
  expect(await screen.findByRole('button', { name: es.balances.youOwe(es.balances.exMember, 'ARS 7,00') })).toBeTruthy();
});

test('sin señal con una lectura anterior se ve lo guardado y cuándo se leyó', async () => {
  jest.mocked(fetchBalances).mockResolvedValueOnce([{ otherId: 'm-beto', owedMinor: 100, currencyCode: 'ARS' }]);
  const { client } = await open();
  await screen.findByRole('button', { name: es.balances.youOwe('Beto', 'ARS 1,00') });
  expect(screen.queryByText(/Última lectura/)).toBeNull();

  jest.mocked(fetchBalances).mockRejectedValue(new Error('sin señal'));
  await act(async () => { await client.refetchQueries({ queryKey: ['balances'] }); });
  expect(await screen.findByText(/Última lectura/)).toBeTruthy();
  expect(screen.getByRole('button', { name: es.balances.youOwe('Beto', 'ARS 1,00') })).toBeTruthy();
});

test('el responsable de un ex miembro lo elige y ve sus saldos', async () => {
  jest.mocked(fetchFormerMembers).mockResolvedValue([{ id: 'm-dani', name: 'Dani', guardianId: 'm-ana' }]);
  jest.mocked(fetchBalances).mockImplementation(async (id) => (id === 'm-dani' ? [{ otherId: 'm-beto', owedMinor: 4000, currencyCode: 'ARS' }] : []));
  await open();
  await fireEvent.press(await screen.findByRole('radio', { name: 'Dani' }));
  expect(await screen.findByRole('button', { name: es.balances.owes('Dani', 'Beto', 'ARS 40,00') })).toBeTruthy();
});

test('un ex miembro a cargo sin saldo no se ofrece: no hay nada que ver', async () => {
  jest.mocked(fetchFormerMembers).mockResolvedValue([{ id: 'm-dani', name: 'Dani', guardianId: 'm-ana' }, { id: 'm-eva', name: 'Eva', guardianId: 'm-ana' }]);
  jest.mocked(fetchBalances).mockResolvedValue([]);
  await open();
  await screen.findByText(es.balances.settled);
  await waitFor(() => expect(fetchBalances).toHaveBeenCalledWith('m-dani'));
  expect(screen.queryByText(es.balances.forMember)).toBeNull();
  expect(screen.queryByText('Dani')).toBeNull();
});

test('un ex miembro a cargo con saldo en cero en todos sus pares tampoco', async () => {
  jest.mocked(fetchFormerMembers).mockResolvedValue([{ id: 'm-dani', name: 'Dani', guardianId: 'm-ana' }]);
  jest.mocked(fetchBalances).mockImplementation(async (id) => (id === 'm-dani' ? [{ otherId: 'm-beto', owedMinor: 0, currencyCode: 'ARS' }] : []));
  await open();
  await screen.findByText(es.balances.settled);
  await waitFor(() => expect(fetchBalances).toHaveBeenCalledWith('m-dani'));
  expect(screen.queryByText(es.balances.forMember)).toBeNull();
});

test('un ex miembro que no está a cargo no se ofrece, pero se nombra', async () => {
  jest.mocked(fetchFormerMembers).mockResolvedValue([{ id: 'm-dani', name: 'Dani', guardianId: 'm-caro' }]);
  jest.mocked(fetchBalances).mockResolvedValue([{ otherId: 'm-dani', owedMinor: 700, currencyCode: 'ARS' }]);
  await open();
  expect(await screen.findByRole('button', { name: es.balances.youOwe('Dani', 'ARS 7,00') })).toBeTruthy();
  expect(screen.queryByText(es.balances.forMember)).toBeNull();
});

// Va al final: navegar deja la ruta abierta para las pruebas que siguen.
test('tocar una persona abre su detalle', async () => {
  jest.mocked(fetchBalances).mockResolvedValue([{ otherId: 'm-beto', owedMinor: -100, currencyCode: 'ARS' }]);
  await open();
  await fireEvent.press(await screen.findByRole('button', { name: es.balances.owesYou('Beto', 'ARS 1,00') }));
  expect(await screen.findByText('detalle')).toBeTruthy();
  await waitFor(() => expect(screen.queryByText(new RegExp(es.balances.title))).toBeNull());
});

// Las pestañas quedan montadas: al volver a ésta hay que leer de nuevo, y al abrirla no se lee dos veces.
test('al volver a la pantalla se vuelven a leer los saldos', async () => {
  await open();
  await screen.findByText(es.balances.settled);
  expect(fetchBalances).toHaveBeenCalledTimes(1);
  await act(async () => router.push('/otra'));
  await screen.findByText('otra');
  await act(async () => router.back());
  await waitFor(() => expect(jest.mocked(fetchBalances).mock.calls.length).toBeGreaterThan(1));
});

describe('monedas', () => {
  const pair = (otherId: string, owedMinor: number, currencyCode: string) => ({ otherId, owedMinor, currencyCode });
  /** Los textos del bloque y de la lista, en el orden en que se ven. */
  const shown = () => screen.getAllByText(/./).map((t) => String(t.props.children));

  test('cada moneda tiene su línea arriba, la del hogar primero, y nada las suma', async () => {
    jest.mocked(fetchBalances).mockResolvedValue([pair('m-beto', 2000, 'USD'), pair('m-caro', -109600, 'ARS')]);
    await open();
    expect(await screen.findByRole('header', { name: es.balances.net.owed })).toBeTruthy();
    expect(screen.getByRole('header', { name: es.balances.net.owe })).toBeTruthy();
    const order = shown();
    expect(order.indexOf(es.balances.net.owed)).toBeLessThan(order.indexOf(es.balances.net.owe));
    // El importe está arriba y en su fila: dos veces cada uno, y ningún otro.
    expect(screen.getAllByText('ARS 1.096,00')).toHaveLength(2);
    expect(screen.getAllByText('USD 20,00')).toHaveLength(2);
    expect(screen.queryByText(/1\.076|1\.116/)).toBeNull();
  });

  test('una fila por persona y moneda, agrupadas por moneda; cualquiera abre a esa persona', async () => {
    jest.mocked(fetchBalances).mockResolvedValue([pair('m-beto', 9000, 'USD'), pair('m-caro', 100, 'ARS'), pair('m-beto', 500, 'ARS')]);
    await open();
    await screen.findByRole('button', { name: es.balances.youOwe('Beto', 'ARS 5,00') });
    const names = screen.getAllByRole('button').map((b) => b.props.accessibilityLabel as string).filter((n) => /ARS|USD/.test(n ?? ''));
    expect(names).toEqual([
      es.balances.youOwe('Beto', 'ARS 5,00'), es.balances.youOwe('Caro', 'ARS 1,00'), es.balances.youOwe('Beto', 'USD 90,00'),
    ]);
    await act(async () => { await fireEvent.press(screen.getByRole('button', { name: names[2]! })); });
    expect(await screen.findByText('detalle')).toBeTruthy();
  });

  test('a mano en la del hogar y debiendo en otra, habla solo de esa', async () => {
    jest.mocked(fetchBalances).mockResolvedValue([pair('m-beto', 2000, 'USD')]);
    await open();
    expect(await screen.findByRole('header', { name: es.balances.net.owe })).toBeTruthy();
    expect(screen.queryByText(es.balances.settled)).toBeNull();
    expect(screen.queryByRole('header', { name: es.balances.net.settled })).toBeNull();
    expect(screen.queryByText(/ARS/)).toBeNull();
  });

  test('una moneda con deudas que se compensan dice cuál es, sin número', async () => {
    jest.mocked(fetchBalances).mockResolvedValue([pair('m-beto', 100, 'ARS'), pair('m-beto', 2000, 'USD'), pair('m-caro', -2000, 'USD')]);
    await open();
    expect(await screen.findByRole('header', { name: `${es.balances.net.even} · USD` })).toBeTruthy();
    expect(screen.getByRole('header', { name: es.balances.net.owe })).toBeTruthy();
  });

  test('al sumarse otra moneda, el bloque no deja líneas viejas ni repetidas', async () => {
    jest.mocked(fetchBalances).mockResolvedValue([pair('m-beto', 100, 'ARS'), pair('m-beto', -200, 'EUR'), pair('m-beto', -300, 'USD')]);
    const { client } = await open();
    await screen.findByRole('button', { name: es.balances.youOwe('Beto', 'ARS 1,00') });
    jest.mocked(fetchBalances).mockResolvedValue([
      pair('m-beto', 100, 'ARS'), pair('m-beto', 400, 'BRL'), pair('m-beto', -200, 'EUR'), pair('m-beto', -300, 'USD'),
    ]);
    await act(async () => { await client.invalidateQueries(); });
    await screen.findByRole('button', { name: es.balances.youOwe('Beto', 'BRL 4,00') });
    // Cada importe, una vez en el bloque y una en su fila.
    for (const amount of ['ARS 1,00', 'BRL 4,00', 'EUR 2,00', 'USD 3,00']) expect(screen.getAllByText(amount)).toHaveLength(2);
  });

  test('"Para saldar todo" no compensa una moneda con otra', async () => {
    jest.mocked(fetchBalances).mockResolvedValue([pair('m-beto', 100, 'ARS')]);
    jest.mocked(fetchTransfers).mockResolvedValue([
      { debtorId: 'm-beto', creditorId: 'm-ana', owedMinor: 5000, currencyCode: 'ARS' },
      { debtorId: 'm-ana', creditorId: 'm-beto', owedMinor: 3000, currencyCode: 'USD' },
    ]);
    await open();
    expect(await screen.findByText(es.balances.transferLine('Beto', 'Ana', 'ARS 50,00'))).toBeTruthy();
    expect(screen.getByText(es.balances.transferLine('Ana', 'Beto', 'USD 30,00'))).toBeTruthy();
  });
});

test('en "Saldos de" primero voy yo y el resto por orden alfabético', async () => {
  jest.mocked(fetchMembers).mockResolvedValue(household([
    member('m-zoe', 'Zoe', { guardianId: 'm-ana' }), member('m-bruno', 'bruno', { guardianId: 'm-ana' }), ANA, BETO,
    member('m-alvaro', 'Álvaro', { guardianId: 'm-ana' }),
  ]) as never);
  await open();
  await screen.findByRole('radio', { name: es.balances.me });
  expect(screen.getAllByRole('radio').map((r) => within(r).getByText(/./).props.children)).toEqual([es.balances.me, 'Álvaro', 'bruno', 'Zoe']);
});
