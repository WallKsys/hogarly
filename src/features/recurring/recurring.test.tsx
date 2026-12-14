import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { useLocalSearchParams } from 'expo-router';
import { Text } from 'react-native';
import Gastos from '../../../app/(tabs)/gastos';
import type { Member } from '@/domain/permissions';
import { useSession } from '@/features/auth/SessionProvider';
import { fetchCycles, fetchExpenses, fetchHouseholdInfo } from '@/features/expenses/api';
import { fetchMembers } from '@/features/members/api';
import {
  fetchOccurrences, fetchPendingOccurrences, fetchRecurring, skipOccurrence, syncRecurring, type Occurrence, type Recurring,
} from '@/features/recurring/api';
import { es } from '@/i18n/es';
import { formatDate } from '@/i18n/format';
import { renderScreen } from '@/test/renderScreen';

jest.mock('@/lib/supabase', () => ({ supabase: {} }));
jest.mock('@/features/auth/SessionProvider', () => ({ useSession: jest.fn() }));
jest.mock('@/features/members/api', () => ({ ...jest.requireActual('@/features/members/api'), fetchMembers: jest.fn() }));
jest.mock('@/features/expenses/api', () => ({
  ...jest.requireActual('@/features/expenses/api'), fetchExpenses: jest.fn(), fetchCycles: jest.fn(), fetchHouseholdInfo: jest.fn(),
}));
jest.mock('@/features/recurring/api', () => ({
  ...jest.requireActual('@/features/recurring/api'),
  fetchRecurring: jest.fn(), fetchOccurrences: jest.fn(), fetchPendingOccurrences: jest.fn(), skipOccurrence: jest.fn(), syncRecurring: jest.fn(),
}));

const ana: Member = { id: 'ana', name: 'Ana', kind: 'person', userId: 'u1', role: 'admin', guardianId: null, weight: 1 };
const beto: Member = { ...ana, id: 'beto', name: 'Beto', userId: 'u2', role: 'member' };
const caro: Member = { ...ana, id: 'caro', name: 'Caro', userId: 'u3', role: 'member' };

const alquiler: Recurring = {
  id: 'r1', concept: 'Alquiler', categoryId: 'casa', categoryName: 'Casa', methodId: 'cash', methodName: 'Efectivo', cardId: null, paidById: 'ana',
  createdById: 'ana', estimatedMinor: 100000, currencyCode: 'ARS', dateRule: { kind: 'day_of_month', day: 10 }, autoConfirm: false, splitBasis: null, scope: 'common',
  visibility: 'open', startsOn: '2026-11-01', endsOn: null, version: 1, shares: [],
};
const internet: Recurring = {
  ...alquiler, id: 'r2', concept: 'Internet', estimatedMinor: 25000, currencyCode: 'ARS', dateRule: { kind: 'week_of_month', week: '1', weekday: 1 },
  autoConfirm: true, visibility: 'private', scope: 'partial',
};
const pending = (over: Partial<Occurrence> = {}): Occurrence => ({
  id: 'o1', recurringId: 'r1', cycleId: 'cy1', expectedOn: '2026-12-10', estimatedMinor: 100000, status: 'pending', transactionId: null, currencyCode: 'ARS', ...over,
});

const press = async (name: string) => fireEvent.press(await screen.findByRole('button', { name }));
const choose = async (name: string) => fireEvent.press(await screen.findByRole('radio', { name }));
const asMe = (user: 'u1' | 'u2' | 'u3') => jest.mocked(useSession).mockReturnValue({ status: 'signed-in', userId: user, retry: async () => {} });
function PantallaCarga() {
  const { tipo } = useLocalSearchParams<{ tipo?: string }>();
  return <Text>{`PANTALLA CARGA ${tipo}`}</Text>;
}
const others = { 'fijo/confirmar/[id]': () => <Text>PANTALLA CONFIRMAR</Text>, 'carga/index': PantallaCarga };

beforeEach(() => {
  jest.clearAllMocks();
  asMe('u1');
  jest.mocked(fetchMembers).mockResolvedValue({ name: 'Casa', basis: 'equal', splitVersion: 1, members: [ana, beto, caro] });
  jest.mocked(fetchHouseholdInfo).mockResolvedValue({
    currencyCode: 'ARS', exponent: 2, today: '2026-12-03', period: { startsOn: '2026-11-25', endsOn: '2026-12-24' },
  });
  jest.mocked(fetchCycles).mockResolvedValue([
    { id: 'cy0', seq: 0, startsOn: '2026-10-25', endsOn: '2026-11-24' },
    { id: 'cy1', seq: 1, startsOn: '2026-11-25', endsOn: '2026-12-24' },
  ]);
  jest.mocked(fetchExpenses).mockResolvedValue([]);
  jest.mocked(fetchRecurring).mockResolvedValue([alquiler, internet]);
  jest.mocked(fetchOccurrences).mockResolvedValue([pending()]);
  jest.mocked(fetchPendingOccurrences).mockResolvedValue([pending()]);
  jest.mocked(skipOccurrence).mockResolvedValue(null);
  jest.mocked(syncRecurring).mockResolvedValue({ created: 0, confirmed: 0 });
});

const openFijos = async () => {
  await renderScreen(Gastos, others);
  await choose(es.recurring.tab);
};

describe('Gastos con solapas', () => {
  test('arranca en Movimientos y Fijos se elige aparte', async () => {
    await renderScreen(Gastos, others);
    expect(await screen.findByText(es.expenses.empty)).toBeTruthy();
    expect(fetchRecurring).not.toHaveBeenCalled();
    await choose(es.recurring.tab);
    expect(await screen.findByText(es.recurring.toConfirm)).toBeTruthy();
  });
});

describe('Fijos: para confirmar', () => {
  test('muestra las pendientes del período con su estimación y su fecha, y Confirmar abre la confirmación', async () => {
    await openFijos();
    expect((await screen.findAllByText(/Alquiler/)).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/ARS 1.000,00/).length).toBeGreaterThan(0);
    expect(fetchOccurrences).toHaveBeenCalledWith('cy1');
    await press(es.recurring.confirm);
    expect(await screen.findByText('PANTALLA CONFIRMAR')).toBeTruthy();
  });

  test('cada fijo y su pendiente dicen su moneda', async () => {
    jest.mocked(fetchRecurring).mockResolvedValue([{ ...alquiler, currencyCode: 'USD' }]);
    jest.mocked(fetchOccurrences).mockResolvedValue([pending({ currencyCode: 'USD' })]);
    jest.mocked(fetchPendingOccurrences).mockResolvedValue([pending({ currencyCode: 'USD' })]);
    await openFijos();
    expect((await screen.findAllByText('USD 1.000,00')).length).toBeGreaterThan(1);
    expect(screen.queryByText(/ARS/)).toBeNull();
  });

  test('lo confirmado sigue en su moneda aunque el fijo haya cambiado', async () => {
    jest.mocked(fetchRecurring).mockResolvedValue([{ ...alquiler, currencyCode: 'USD', estimatedMinor: 5000 }]);
    jest.mocked(fetchOccurrences).mockResolvedValue([pending({ status: 'confirmed', transactionId: 't1' })]);
    jest.mocked(fetchPendingOccurrences).mockResolvedValue([]);
    await openFijos();
    expect(await screen.findByText('ARS 1.000,00')).toBeTruthy();
    expect(screen.getByText('USD 50,00')).toBeTruthy();
  });

  test('lo confirmado muestra lo que se pagó y no lo estimado', async () => {
    jest.mocked(fetchOccurrences).mockResolvedValue([pending({ status: 'confirmed', transactionId: 't1', paid: { amountMinor: 123400, currencyCode: 'ARS' } })]);
    jest.mocked(fetchPendingOccurrences).mockResolvedValue([]);
    await openFijos();
    expect(await screen.findByText('ARS 1.234,00')).toBeTruthy();
  });

  test('cada pendiente trae su importe aparte y sus acciones', async () => {
    await openFijos();
    expect((await screen.findAllByText('ARS 1.000,00')).length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: es.recurring.confirm })).toBeTruthy();
    expect(screen.getByRole('button', { name: es.recurring.skip })).toBeTruthy();
    expect(screen.getByRole('header', { name: es.recurring.toConfirm })).toBeTruthy();
    expect(screen.getByRole('header', { name: es.recurring.all })).toBeTruthy();
  });

  test('saltear pregunta primero y después llama a la operación', async () => {
    await openFijos();
    await press(es.recurring.skip);
    expect(await screen.findByText(new RegExp(es.recurring.skipAsk.replace('?', '\\?')))).toBeTruthy();
    expect(skipOccurrence).not.toHaveBeenCalled();
    await press(es.recurring.skipYes);
    await waitFor(() => expect(skipOccurrence).toHaveBeenCalledWith({ occurrenceId: 'o1' }));
  });

  test('las confirmadas y las salteadas se ven como tales y ya no se confirman', async () => {
    jest.mocked(fetchOccurrences).mockResolvedValue([
      pending({ id: 'o1', status: 'confirmed', transactionId: 't1' }), pending({ id: 'o2', recurringId: 'r2', status: 'skipped' }),
    ]);
    jest.mocked(fetchPendingOccurrences).mockResolvedValue([]);
    await openFijos();
    expect(await screen.findByText(new RegExp(es.recurring.confirmed))).toBeTruthy();
    expect(screen.getByText(new RegExp(es.recurring.skipped))).toBeTruthy();
    expect(screen.queryByRole('button', { name: es.recurring.confirm })).toBeNull();
    expect(screen.getByText(es.recurring.nothingToConfirm)).toBeTruthy();
  });

  test('un miembro común no confirma ni saltea el fijo de otro', async () => {
    asMe('u3');
    await openFijos();
    await screen.findAllByText(/Alquiler/);
    expect(screen.queryByRole('button', { name: es.recurring.confirm })).toBeNull();
    expect(screen.queryByRole('button', { name: es.recurring.skip })).toBeNull();
  });
});

describe('Fijos: pendientes de varios períodos', () => {
  test('una pendiente de un período anterior sigue a la vista para confirmarla o saltearla', async () => {
    jest.mocked(fetchOccurrences).mockResolvedValue([]);
    jest.mocked(fetchPendingOccurrences).mockResolvedValue([pending({ id: 'vieja', cycleId: 'cy0', expectedOn: '2026-11-10' })]);
    await openFijos();
    expect(await screen.findByText(new RegExp(formatDate('2026-11-10')))).toBeTruthy();
    await press(es.recurring.confirm);
    expect(await screen.findByText('PANTALLA CONFIRMAR')).toBeTruthy();
  });

  test('los botones de cada pendiente van justo debajo de su fijo', async () => {
    jest.mocked(fetchPendingOccurrences).mockResolvedValue([pending(), pending({ id: 'o2', recurringId: 'r2' })]);
    await openFijos();
    await screen.findAllByText(/Internet/);
    const texts = screen.getAllByText(/^(Alquiler|Internet|Confirmar|Esta vez no)$/).map((n) => n.props.children);
    expect(texts.slice(0, 6)).toEqual(['Alquiler', es.recurring.confirm, es.recurring.skip, 'Internet', es.recurring.confirm, es.recurring.skip]);
  });
});

describe('Fijos: borrados', () => {
  test('lo confirmado de un fijo borrado ya no viene en la lista, y la pantalla sigue andando', async () => {
    jest.mocked(fetchRecurring).mockResolvedValue([internet]);
    jest.mocked(fetchOccurrences).mockResolvedValue([pending({ status: 'confirmed', transactionId: 't1' })]);
    jest.mocked(fetchPendingOccurrences).mockResolvedValue([]);
    await openFijos();
    expect(await screen.findByText(es.recurring.nothingToConfirm)).toBeTruthy();
    expect(await screen.findByText(/Internet/)).toBeTruthy();
    expect(screen.queryByText('Alquiler')).toBeNull();
  });
});

describe('Fijos: todos', () => {
  test('lista cada fijo con su estimación, su regla en palabras, si es automático y el candado de lo privado', async () => {
    await openFijos();
    expect(await screen.findByText(new RegExp(`Día 10 de cada mes`))).toBeTruthy();
    expect(screen.getByText(/Primer lunes del mes/)).toBeTruthy();
    expect(screen.getAllByText(new RegExp(es.recurring.auto)).length).toBe(1);
    expect(screen.getAllByText(new RegExp(es.recurring.private)).length).toBe(1);
  });

  test('Nuevo fijo va arriba de todo, sin scrollear la lista', async () => {
    await openFijos();
    await screen.findAllByText(/Internet/);
    const texts = screen.getAllByText(new RegExp(`^(${es.recurring.add}|${es.recurring.toConfirm}|${es.recurring.all})$`)).map((n) => n.props.children);
    expect(texts[0]).toBe(es.recurring.add);
  });

  test('sin fijos invita a crear el primero, y Nuevo fijo abre la carga con Fijo elegido', async () => {
    jest.mocked(fetchRecurring).mockResolvedValue([]);
    jest.mocked(fetchOccurrences).mockResolvedValue([]);
    jest.mocked(fetchPendingOccurrences).mockResolvedValue([]);
    await openFijos();
    expect(await screen.findByText(es.recurring.none)).toBeTruthy();
    await press(es.recurring.add);
    expect(await screen.findByText('PANTALLA CARGA fijo')).toBeTruthy();
  });
});

describe('sincronización', () => {
  test('se sincroniza una vez al abrir Gastos', async () => {
    await renderScreen(Gastos, others);
    await screen.findByText(es.expenses.empty);
    expect(syncRecurring).toHaveBeenCalledTimes(1);
  });

  test('si se creó o confirmó algo, vuelve a leer los fijos', async () => {
    let finish: (done: { created: number; confirmed: number }) => void = () => {};
    jest.mocked(syncRecurring).mockReturnValue(new Promise((resolve) => { finish = resolve; }));
    await openFijos();
    await screen.findByText(es.recurring.toConfirm);
    const before = jest.mocked(fetchRecurring).mock.calls.length;
    finish({ created: 1, confirmed: 0 });
    await waitFor(() => expect(jest.mocked(fetchRecurring).mock.calls.length).toBeGreaterThan(before));
  });

  test('si falla la sincronización, no rompe la pantalla', async () => {
    jest.mocked(syncRecurring).mockRejectedValue(new Error('sin señal'));
    await renderScreen(Gastos, others);
    expect(await screen.findByText(es.expenses.empty)).toBeTruthy();
  });
});
