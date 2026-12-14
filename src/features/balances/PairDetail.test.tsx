import { act, fireEvent, screen, within } from '@testing-library/react-native';
import { fetchPayments, registerPayment } from '@/features/payments/api';
import { Text } from 'react-native';
import { fetchDetail, fetchFormerMembers, fetchPurchaseCategories, type BalanceLine } from '@/features/balances/api';
import { PairDetail } from '@/features/balances/PairDetail';
import { useSession } from '@/features/auth/SessionProvider';
import { fetchHouseholdInfo } from '@/features/expenses/api';
import { fetchCategories } from '@/features/household/categories';
import { fetchMembers } from '@/features/members/api';
import { es } from '@/i18n/es';
import { renderScreen } from '@/test/renderScreen';
import { StyleSheet } from 'react-native';
import { palettes } from '@/ui/theme';

jest.mock('@/lib/supabase', () => ({ supabase: {} }));
jest.mock('@/features/auth/SessionProvider', () => ({ useSession: jest.fn() }));
jest.mock('@/features/balances/api', () => ({ ...jest.requireActual('@/features/balances/api'), fetchDetail: jest.fn(), fetchFormerMembers: jest.fn(), fetchPurchaseCategories: jest.fn() }));
jest.mock('@/features/household/categories', () => ({ ...jest.requireActual('@/features/household/categories'), fetchCategories: jest.fn() }));
jest.mock('@/features/expenses/api', () => ({ ...jest.requireActual('@/features/expenses/api'), fetchHouseholdInfo: jest.fn() }));
jest.mock('@/features/payments/api', () => ({ ...jest.requireActual('@/features/payments/api'), registerPayment: jest.fn(), fetchPayments: jest.fn(async () => []) }));
jest.mock('@/features/members/api', () => ({ ...jest.requireActual('@/features/members/api'), fetchMembers: jest.fn() }));

const member = (id: string, name: string, over: Record<string, unknown> = {}) =>
  ({ id, name, kind: 'person', userId: null, role: 'member', guardianId: null, weight: 1, ...over });
const line = (over: Partial<BalanceLine>): BalanceLine => ({
  currencyCode: 'ARS',
  kind: 'expense', purchaseId: 'p1', paymentId: null, occurredOn: '2026-12-03', concept: 'Heladera', amountMinor: 10000,
  installmentNumber: 1, installmentCount: 1, pending: false, ...over,
});

const open = (memberId = 'm-ana') => renderScreen(() => <PairDetail memberId={memberId} otherId="m-beto" />, { 'gasto/[id]': () => <Text>gasto abierto</Text> });

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(useSession).mockReturnValue({ status: 'signed-in', userId: 'u1', retry: async () => {} });
  jest.mocked(fetchHouseholdInfo).mockResolvedValue({
    currencyCode: 'ARS', exponent: 2, today: '2026-12-12', period: { startsOn: '2026-11-25', endsOn: '2026-12-24' },
  });
  jest.mocked(fetchMembers).mockResolvedValue({
    name: 'Casa', basis: 'equal', splitVersion: 1,
    members: [member('m-ana', 'Ana', { userId: 'u1' }), member('m-beto', 'Beto', { userId: 'u2' }), member('m-fondo', 'Fondo', { kind: 'fund', guardianId: 'm-ana' })],
  } as never);
  jest.mocked(fetchDetail).mockResolvedValue([]);
  jest.mocked(fetchCategories).mockResolvedValue([{ id: 'c1', name: 'Comida' }]);
  jest.mocked(fetchPurchaseCategories).mockResolvedValue({ p1: 'c1' });
  jest.mocked(fetchFormerMembers).mockResolvedValue([]);
  jest.mocked(fetchPayments).mockResolvedValue([]);
});
afterEach(async () => { for (let i = 0; i < 50; i++) await Promise.resolve(); });

// Mirando lo propio, el bloque dice la persona, el número y quién debe.
const mine = async (caption: string, amount?: string, other = 'Beto') => {
  expect(await screen.findByRole('header', { name: other })).toBeTruthy();
  expect(await screen.findByText(caption)).toBeTruthy();
  if (amount) expect(screen.getAllByText(amount).length).toBeGreaterThan(0);
};
// El saldo es el título del bloque y, abajo, el número.
const heading = async (title: string, amount?: string) => {
  expect(await screen.findByRole('header', { name: title })).toBeTruthy();
  if (amount) expect(screen.getAllByText(amount).length).toBeGreaterThan(0);
};

test('un gasto, un reintegro y un pago suman el total que se muestra', async () => {
  jest.mocked(fetchDetail).mockResolvedValue([
    line({ amountMinor: 10000 }),
    line({ kind: 'refund', concept: 'Heladera', amountMinor: -2500, purchaseId: 'p2' }),
    line({ kind: 'payment', purchaseId: null, paymentId: 'pay1', concept: null, amountMinor: -3000 }),
  ]);
  await open();
  await mine(es.balances.youOweNow, 'ARS 45,00');
  expect(screen.getByText(es.balances.payment)).toBeTruthy();
  expect(screen.getByText('−ARS 25,00')).toBeTruthy();
  expect(screen.getByText(new RegExp(es.balances.refund))).toBeTruthy();
  expect(screen.getByRole('header', { name: es.balances.sources })).toBeTruthy();
  expect(screen.getByRole('button', { name: es.nav.back })).toBeTruthy();
});

test('lo que Beto le debe a Ana se lee al revés', async () => {
  jest.mocked(fetchDetail).mockResolvedValue([line({ amountMinor: -10000 })]);
  await open();
  await mine(es.balances.owesYouNow, 'ARS 100,00');
});

test('en cero dice que están al día', async () => {
  jest.mocked(fetchDetail).mockResolvedValue([line({ amountMinor: 500 }), line({ amountMinor: -500, purchaseId: 'p9' })]);
  await open();
  await mine(es.balances.evenNow);
});

test('un pago pendiente va aparte y no cambia el total', async () => {
  jest.mocked(fetchDetail).mockResolvedValue([
    line({ amountMinor: 10000 }),
    line({ kind: 'payment', purchaseId: null, paymentId: 'pay1', concept: null, amountMinor: -10000, pending: true }),
  ]);
  await open();
  await mine(es.balances.youOweNow, 'ARS 100,00');
  expect(screen.getByText(es.balances.pendingTitle)).toBeTruthy();
});

test('una cuota dice cuál es', async () => {
  jest.mocked(fetchDetail).mockResolvedValue([line({ installmentNumber: 2, installmentCount: 6 })]);
  await open();
  expect(await screen.findByText('Heladera 2/6')).toBeTruthy();
});

test('sin movimientos lo dice', async () => {
  await open();
  expect(await screen.findByText(es.balances.empty)).toBeTruthy();
});

test('un gasto que no se puede ver no se nombra ni se abre', async () => {
  jest.mocked(fetchDetail).mockResolvedValue([line({ concept: null })]);
  await open();
  const row = await screen.findByText(es.balances.noConcept);
  await fireEvent.press(row);
  expect(screen.queryByText('gasto abierto')).toBeNull();
});

test('para alguien a cargo el total se lee con los dos nombres', async () => {
  jest.mocked(fetchDetail).mockResolvedValue([line({ amountMinor: 5000 })]);
  await open('m-fondo');
  await heading(es.balances.owesThird('Fondo', 'Beto'), 'ARS 50,00');
});

test('al día con alguien a cargo, no habla de "vos"', async () => {
  await open('m-fondo');
  await heading(es.balances.settledThird('Fondo', 'Beto'));
});

test('si la lectura falla se puede reintentar', async () => {
  jest.mocked(fetchDetail).mockRejectedValueOnce(new Error('sin señal'));
  await open();
  expect(await screen.findByRole('button', { name: es.offline.retry })).toBeTruthy();
});

test('el nombre de un ex miembro sale de la lista de quienes ya no están', async () => {
  jest.mocked(fetchFormerMembers).mockResolvedValue([{ id: 'm-beto', name: 'Beto (ex)', guardianId: null }]);
  jest.mocked(fetchMembers).mockResolvedValue({ name: 'Casa', basis: 'equal', splitVersion: 1, members: [member('m-ana', 'Ana', { userId: 'u1' })] } as never);
  jest.mocked(fetchDetail).mockResolvedValue([line({ amountMinor: 2000 })]);
  await open();
  await mine(es.balances.youOweNow, 'ARS 20,00', 'Beto (ex)');
});

describe('monedas', () => {
  const usd = (amountMinor: number, over: Partial<BalanceLine> = {}) =>
    line({ currencyCode: 'USD', purchaseId: 'pu', concept: 'Hotel', amountMinor, ...over });
  const section = async (code: string) => within(await screen.findByTestId(`currency-${code}`));
  const tap = async (within_: ReturnType<typeof within>, name: string) =>
    act(async () => { await fireEvent.press(within_.getByRole('button', { name })); });

  test('si aparece otra moneda con un pago a medio escribir, lo escrito sigue', async () => {
    jest.mocked(fetchDetail).mockResolvedValueOnce([line({ amountMinor: 10000 })]).mockResolvedValue([line({ amountMinor: 10000 }), usd(2000)]);
    const { client } = await open();
    await act(async () => { await fireEvent.press(await screen.findByRole('button', { name: es.payments.register })); });
    await act(async () => { await fireEvent.changeText(screen.getByLabelText(es.payments.amount), '12,34'); });
    await act(async () => { await client.invalidateQueries(); });
    expect(await screen.findByTestId('currency-USD')).toBeTruthy();
    expect(screen.getByLabelText(es.payments.amount).props.value).toBe('12,34');
  });

  test('cada moneda tiene su sección, con su frase, su total y su botón; la del hogar primero', async () => {
    jest.mocked(fetchDetail).mockResolvedValue([usd(-2000), line({ amountMinor: 10000 })]);
    await open();
    expect(await screen.findByRole('header', { name: es.balances.pairTitle(null, 'Beto') })).toBeTruthy();
    const ars = await section('ARS');
    expect(ars.getByText(es.balances.detailOwesTo('Beto'))).toBeTruthy();
    expect(ars.getAllByText('ARS 100,00').length).toBeGreaterThan(0);
    expect(ars.getByRole('button', { name: es.payments.register })).toBeTruthy();
    expect(ars.queryByText(/USD/)).toBeNull();
    const dollars = await section('USD');
    expect(dollars.getByText(es.balances.detailOwedBy('Beto'))).toBeTruthy();
    expect(dollars.getAllByText('USD 20,00').length).toBeGreaterThan(0);
    expect(dollars.getByRole('button', { name: es.payments.received })).toBeTruthy();
    expect(screen.getAllByTestId(/^currency-/).map((v) => v.props.testID)).toEqual(['currency-ARS', 'currency-USD']);
    expect(screen.queryByText(/80,00|120,00/)).toBeNull();
  });

  test('para alguien a cargo, el título los nombra a los dos', async () => {
    jest.mocked(fetchDetail).mockResolvedValue([line({ amountMinor: 100 }), usd(200)]);
    await open('m-fondo');
    expect(await screen.findByRole('header', { name: es.balances.pairTitle('Fondo', 'Beto') })).toBeTruthy();
  });

  test('registrar desde una sección manda su moneda y su deuda, y no abre el formulario de la otra', async () => {
    jest.mocked(registerPayment).mockResolvedValue({ paymentId: 'x', version: 1, status: 'pending' });
    jest.mocked(fetchDetail).mockResolvedValue([line({ amountMinor: 10000 }), usd(2000)]);
    await open();
    const dollars = await section('USD');
    await tap(dollars, es.payments.register);
    expect(screen.getAllByLabelText(es.payments.amount)).toHaveLength(1);
    expect(dollars.getByLabelText(es.payments.amount).props.value).toBe('20,00');
    expect((await section('ARS')).getByRole('button', { name: es.payments.register })).toBeTruthy();
    await tap(dollars, es.payments.save);
    expect(registerPayment).toHaveBeenCalledWith(expect.objectContaining({ fromId: 'm-ana', toId: 'm-beto', amount: 2000, currencyCode: 'USD' }));
    expect(dollars.getByText(es.payments.savedPending)).toBeTruthy();
    expect((await section('ARS')).queryByText(es.payments.savedPending)).toBeNull();
  });

  test('lo que espera confirmación cuenta solo en su moneda', async () => {
    jest.mocked(fetchDetail).mockResolvedValue([line({ amountMinor: 10000 }), usd(2000), { ...waiting(-4000), currencyCode: 'ARS' }]);
    await open();
    expect((await section('ARS')).getByText(es.payments.alreadyPending('ARS 40,00'))).toBeTruthy();
    const dollars = await section('USD');
    expect(dollars.queryByText(/por confirmar/)).toBeNull();
    await tap(dollars, es.payments.register);
    expect(dollars.getByLabelText(es.payments.amount).props.value).toBe('20,00');
  });

  test('en cero en la del hogar y debiendo en otra, no dice que están al día en general', async () => {
    jest.mocked(fetchDetail).mockResolvedValue([line({ amountMinor: 500 }), line({ amountMinor: -500, purchaseId: 'p9' }), usd(2000)]);
    await open();
    expect(await screen.findByRole('header', { name: es.balances.pairTitle(null, 'Beto') })).toBeTruthy();
    expect(screen.queryByText(es.balances.detailTotalZero('Beto'))).toBeNull();
    // La sección en cero dice de qué moneda habla.
    expect((await section('ARS')).getByText(`${es.balances.detailTotalZero('Beto')} · ARS`)).toBeTruthy();
    expect((await section('USD')).getByRole('button', { name: es.payments.register })).toBeTruthy();
  });

  test('un pago pendiente en una moneda sin deuda se ve y se puede cancelar', async () => {
    jest.mocked(fetchDetail).mockResolvedValue([line({ amountMinor: 10000 }), { ...waiting(-3000), currencyCode: 'USD' }]);
    jest.mocked(fetchPayments).mockResolvedValue([paid({ currencyCode: 'USD' })]);
    await open();
    const dollars = await section('USD');
    expect(dollars.getByText(es.payments.line('Ana', 'Beto', 'USD 30,00'))).toBeTruthy();
    expect(dollars.getByRole('button', { name: es.payments.cancel })).toBeTruthy();
    expect((await section('ARS')).queryByText(es.payments.line('Ana', 'Beto', 'USD 30,00'))).toBeNull();
  });

  test('un rechazado en otra moneda va en la sección de esa moneda', async () => {
    jest.mocked(fetchDetail).mockResolvedValue([line({ amountMinor: 10000 })]);
    jest.mocked(fetchPayments).mockResolvedValue([
      paid({ currencyCode: 'USD', status: 'rejected', rejectionNote: 'No llegó', resolvedAt: new Date().toISOString() }),
    ]);
    await open();
    expect((await section('USD')).getByText(es.payments.rejectedTitle)).toBeTruthy();
    expect((await section('ARS')).queryByText(es.payments.rejectedTitle)).toBeNull();
  });

  test('con una sola moneda que no es la del hogar, se ve como siempre, en esa', async () => {
    jest.mocked(registerPayment).mockResolvedValue({ paymentId: 'x', version: 1, status: 'pending' });
    jest.mocked(fetchDetail).mockResolvedValue([usd(2000)]);
    await open();
    await mine(es.balances.youOweNow, 'USD 20,00');
    expect(screen.queryByTestId(/^currency-/)).toBeNull();
    await press(es.payments.register);
    await press(es.payments.save);
    expect(registerPayment).toHaveBeenCalledWith(expect.objectContaining({ amount: 2000, currencyCode: 'USD' }));
  });
});

describe('de dónde sale', () => {
  const color = (text: string) => (StyleSheet.flatten(screen.getByText(text).props.style) as { color: string }).color;
  const green = [palettes.light.positive, palettes.dark.positive];

  test('cada renglón es una tarjeta con su parte, quién pagó y el día; lo que resta va en verde', async () => {
    jest.mocked(fetchDetail).mockResolvedValue([line({ amountMinor: -4200, concept: 'Super' }), line({ amountMinor: 2600, concept: 'Nafta', purchaseId: 'p2' })]);
    await open();
    await mine(es.balances.owesYouNow, 'ARS 16,00');
    expect(screen.getByText('Su parte · pagaste vos · 3 dic')).toBeTruthy();
    expect(screen.getByText('Tu parte · pagó Beto · 3 dic')).toBeTruthy();
    expect(green).not.toContain(color('ARS 42,00'));
    expect(green).toContain(color('−ARS 26,00'));
    const row = screen.getByRole('button', { name: 'Super' });
    expect(StyleSheet.flatten(row.props.style)).toMatchObject({ borderRadius: 18 });
    expect(within(row).getByTestId('circulo')).toBeTruthy();
    expect(await within(row).findByTestId('icono-food-apple')).toBeTruthy();
    expect(jest.mocked(fetchPurchaseCategories).mock.calls[0]?.[0]).toEqual(['p1', 'p2']);
  });

  test('un gasto que no se ve lleva un candado', async () => {
    jest.mocked(fetchDetail).mockResolvedValue([line({ concept: null, purchaseId: null })]);
    await open();
    expect(await screen.findByText(es.balances.noConcept)).toBeTruthy();
    expect(screen.getByTestId('icono-lock-outline')).toBeTruthy();
    expect(screen.queryByRole('button', { name: es.balances.noConcept })).toBeNull();
  });
});

describe('un pago confirmado dentro de "De dónde sale"', () => {
  const green = [palettes.light.positive, palettes.dark.positive];
  const confirmed = (amountMinor: number) => line({ kind: 'payment', purchaseId: null, paymentId: 'pay1', concept: null, amountMinor });

  test('lo que me pagaron va con "−" y en verde, como lo demás que resta', async () => {
    jest.mocked(fetchDetail).mockResolvedValue([line({ amountMinor: -10000 }), confirmed(3000)]);
    jest.mocked(fetchPayments).mockResolvedValue([paid({ fromId: 'm-beto', toId: 'm-ana', status: 'confirmed' })]);
    await open();
    expect(await screen.findByText(es.payments.who('Beto', 'Ana'))).toBeTruthy();
    expect(green).toContain((StyleSheet.flatten(screen.getByText('−ARS 30,00').props.style) as { color: string }).color);
    expect(screen.getByRole('button', { name: es.payments.undo })).toBeTruthy();
  });

  test('uno que suma al total va sin signo', async () => {
    jest.mocked(fetchDetail).mockResolvedValue([line({ amountMinor: 10000 }), confirmed(3000)]);
    jest.mocked(fetchPayments).mockResolvedValue([paid({ fromId: 'm-beto', toId: 'm-ana', status: 'confirmed' })]);
    await open();
    expect(await screen.findByText(es.payments.who('Beto', 'Ana'))).toBeTruthy();
    expect(screen.getAllByText('ARS 30,00').length).toBeGreaterThan(0);
    expect(screen.queryByText('−ARS 30,00')).toBeNull();
  });
});

// Va al final: navegar deja la ruta abierta para las pruebas que siguen.
test('tocar un gasto con concepto lo abre', async () => {
  jest.mocked(fetchDetail).mockResolvedValue([line({})]);
  await open();
  await fireEvent.press(await screen.findByText('Heladera'));
  expect(await screen.findByText('gasto abierto')).toBeTruthy();
  await act(async () => {});
});

const press = async (name: string) => act(async () => { await fireEvent.press(screen.getByRole('button', { name })); });

test('si debo, ofrece registrar un pago con lo que debo', async () => {
  jest.mocked(registerPayment).mockResolvedValue({ paymentId: 'x', version: 1, status: 'pending' });
  jest.mocked(fetchDetail).mockResolvedValue([line({ amountMinor: 10000 })]);
  await open();
  await mine(es.balances.youOweNow);
  expect(screen.queryByRole('button', { name: es.payments.received })).toBeNull();
  await press(es.payments.register);
  expect(screen.getByLabelText(es.payments.amount).props.value).toBe('100,00');
  await press(es.payments.save);
  expect(registerPayment).toHaveBeenCalledWith(expect.objectContaining({ fromId: 'm-ana', toId: 'm-beto', amount: 10000 }));
  expect(await screen.findByText(es.payments.savedPending)).toBeTruthy();
  expect(screen.queryByLabelText(es.payments.amount)).toBeNull();
});

test('si me deben, ofrece cargar lo que me pagaron', async () => {
  jest.mocked(registerPayment).mockResolvedValue({ paymentId: 'x', version: 1, status: 'confirmed' });
  jest.mocked(fetchDetail).mockResolvedValue([line({ amountMinor: -10000 })]);
  await open();
  await mine(es.balances.owesYouNow);
  expect(screen.queryByRole('button', { name: es.payments.register })).toBeNull();
  await press(es.payments.received);
  await press(es.payments.save);
  expect(registerPayment).toHaveBeenCalledWith(expect.objectContaining({ fromId: 'm-beto', toId: 'm-ana', amount: 10000 }));
  expect(await screen.findByText(es.payments.savedConfirmed)).toBeTruthy();
});

test('al día no hay nada que pagar', async () => {
  await open();
  await screen.findByText(es.balances.empty);
  expect(screen.queryByRole('button', { name: es.payments.register })).toBeNull();
  expect(screen.queryByRole('button', { name: es.payments.received })).toBeNull();
});

test('quien no es parte ni responsable no ve los botones', async () => {
  jest.mocked(useSession).mockReturnValue({ status: 'signed-in', userId: 'u3', retry: async () => {} });
  jest.mocked(fetchMembers).mockResolvedValue({
    name: 'Casa', basis: 'equal', splitVersion: 1,
    members: [member('m-ana', 'Ana', { userId: 'u1' }), member('m-beto', 'Beto', { userId: 'u2' }), member('m-caro', 'Caro', { userId: 'u3' })],
  } as never);
  jest.mocked(fetchDetail).mockResolvedValue([line({ amountMinor: 10000 })]);
  await open();
  await heading(es.balances.owesThird('Ana', 'Beto'));
  expect(screen.queryByRole('button', { name: es.payments.register })).toBeNull();
});

test('el responsable carga lo que cobró quien tiene a cargo', async () => {
  jest.mocked(fetchDetail).mockResolvedValue([line({ amountMinor: -10000 })]);
  await open('m-fondo');
  await heading(es.balances.owesThird('Beto', 'Fondo'));
  expect(screen.getByRole('button', { name: es.payments.receivedFor('Fondo') })).toBeTruthy();
});

const paid = (over: Record<string, unknown> = {}) => ({
  id: 'pay1', fromId: 'm-ana', toId: 'm-beto', amountMinor: 3000, currencyCode: 'ARS', paidOn: '2026-12-10', note: null, status: 'pending' as const, version: 1,
  rejectionNote: null, resolvedAt: null, ...over,
});

test('un pago del par sale una sola vez, con sus botones', async () => {
  jest.mocked(fetchDetail).mockResolvedValue([
    line({ amountMinor: 10000 }),
    line({ kind: 'payment', purchaseId: null, paymentId: 'pay1', concept: null, amountMinor: -3000, pending: true }),
  ]);
  jest.mocked(fetchPayments).mockResolvedValue([paid()]);
  await open();
  expect(await screen.findByText(es.payments.line('Ana', 'Beto', 'ARS 30,00'))).toBeTruthy();
  expect(screen.queryByText(es.balances.payment)).toBeNull();
  expect(screen.getByRole('button', { name: es.payments.edit })).toBeTruthy();
});

test('los rechazados del par se le muestran a quien pagó, y los de otros pares no', async () => {
  jest.mocked(fetchDetail).mockResolvedValue([line({ amountMinor: 10000 })]);
  jest.mocked(fetchPayments).mockResolvedValue([
    paid({ status: 'rejected', rejectionNote: 'No llegó', resolvedAt: new Date().toISOString() }),
    paid({ id: 'pay2', toId: 'm-fondo', amountMinor: 900 }),
  ]);
  await open();
  expect(await screen.findByText(new RegExp(es.payments.rejected('No llegó')))).toBeTruthy();
  expect(screen.queryByText(es.payments.line('Ana', 'Fondo', 'ARS 9,00'))).toBeNull();
});

const waiting = (amountMinor: number) => line({ kind: 'payment', purchaseId: null, paymentId: 'pay1', concept: null, amountMinor, pending: true });

test('con un pago ya por confirmar, avisa y sugiere solo lo que falta', async () => {
  jest.mocked(fetchDetail).mockResolvedValue([line({ amountMinor: 10000 }), waiting(-4000)]);
  await open();
  expect(await screen.findByText(es.payments.alreadyPending('ARS 40,00'))).toBeTruthy();
  await press(es.payments.register);
  expect(screen.getByLabelText(es.payments.amount).props.value).toBe('60,00');
});

test('si lo que espera confirmación cubre la deuda, el monto viene vacío', async () => {
  jest.mocked(fetchDetail).mockResolvedValue([line({ amountMinor: -10000 }), waiting(10000)]);
  await open();
  await screen.findByText(es.payments.alreadyPending('ARS 100,00'));
  await press(es.payments.received);
  expect(screen.getByLabelText(es.payments.amount).props.value).toBe('');
});

test('los rechazados van bajo su propio título', async () => {
  jest.mocked(fetchDetail).mockResolvedValue([line({ amountMinor: 10000 })]);
  jest.mocked(fetchPayments).mockResolvedValue([paid({ status: 'rejected', rejectionNote: 'No llegó', resolvedAt: new Date().toISOString() })]);
  await open();
  expect(await screen.findByText(es.payments.rejectedTitle)).toBeTruthy();
});

test('si me debe alguien que tengo a cargo, me ofrece cargar lo que me pagó', async () => {
  jest.mocked(fetchMembers).mockResolvedValue({
    name: 'Casa', basis: 'equal', splitVersion: 1,
    members: [member('m-ana', 'Ana', { userId: 'u1' }), member('m-beto', 'Beto', { guardianId: 'm-ana' }), member('m-caro', 'Caro', { userId: 'u3' })],
  } as never);
  jest.mocked(fetchDetail).mockResolvedValue([line({ amountMinor: -10000 })]);
  await open();
  expect(await screen.findByRole('button', { name: es.payments.received })).toBeTruthy();
});

// El botón de cada combinación, mirado desde mi vista y desde la de quien tengo a cargo. Positivo: el primero debe.
test.each([
  ['m-ana', 'm-beto', 10000, es.payments.register],
  ['m-ana', 'm-beto', -10000, es.payments.received],
  ['m-ana', 'm-fondo', 10000, es.payments.register],
  ['m-ana', 'm-fondo', -10000, es.payments.received],
  ['m-fondo', 'm-beto', 10000, es.payments.register],
  ['m-fondo', 'm-beto', -10000, es.payments.receivedFor('Fondo')],
  ['m-fondo', 'm-ana', 10000, es.payments.received],
  ['m-fondo', 'm-ana', -10000, es.payments.register],
  ['m-fondo', 'm-hijo', 10000, es.payments.register],
  ['m-fondo', 'm-hijo', -10000, es.payments.register],
])('mirando %s con %s y saldo %i, el botón es "%s"', async (memberId, otherId, amountMinor, label) => {
  jest.mocked(fetchMembers).mockResolvedValue({
    name: 'Casa', basis: 'equal', splitVersion: 1,
    members: [
      member('m-ana', 'Ana', { userId: 'u1' }), member('m-beto', 'Beto', { userId: 'u2' }),
      member('m-fondo', 'Fondo', { kind: 'fund', guardianId: 'm-ana' }), member('m-hijo', 'Hijo', { guardianId: 'm-ana' }),
    ],
  } as never);
  jest.mocked(fetchDetail).mockResolvedValue([line({ amountMinor })]);
  await renderScreen(() => <PairDetail memberId={memberId} otherId={otherId} />);
  expect(await screen.findByRole('button', { name: label })).toBeTruthy();
});

test('el saldo con alguien que no es ni fue del hogar lo dice y deja volver', async () => {
  await renderScreen(() => <PairDetail memberId="m-ana" otherId="m-nadie" />);
  expect(await screen.findByText(es.members.unavailable)).toBeTruthy();
  expect(screen.getAllByRole('button', { name: es.nav.back })).toHaveLength(2);
});
