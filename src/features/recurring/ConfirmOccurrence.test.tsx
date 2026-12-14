import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import Confirmar from '../../../app/fijo/confirmar/[id]';
import type { Member } from '@/domain/permissions';
import { useSession } from '@/features/auth/SessionProvider';
import { fetchHouseholdInfo } from '@/features/expenses/api';
import { fetchMembers } from '@/features/members/api';
import { confirmOccurrence, fetchOccurrence, fetchRecurring, type Occurrence, type Recurring } from '@/features/recurring/api';
import { es } from '@/i18n/es';
import { formatDate } from '@/i18n/format';
import { ApiError } from '@/lib/api';
import { renderScreen } from '@/test/renderScreen';

jest.mock('@/lib/supabase', () => ({ supabase: {} }));
jest.mock('@/features/auth/SessionProvider', () => ({ useSession: jest.fn() }));
jest.mock('@/features/members/api', () => ({ ...jest.requireActual('@/features/members/api'), fetchMembers: jest.fn() }));
jest.mock('@/features/expenses/api', () => ({ ...jest.requireActual('@/features/expenses/api'), fetchHouseholdInfo: jest.fn() }));
jest.mock('@/features/recurring/api', () => ({
  ...jest.requireActual('@/features/recurring/api'), fetchRecurring: jest.fn(), fetchOccurrence: jest.fn(), confirmOccurrence: jest.fn(),
}));

const ana: Member = { id: 'ana', name: 'Ana', kind: 'person', userId: 'u1', role: 'admin', guardianId: null, weight: 1 };
const caro: Member = { ...ana, id: 'caro', name: 'Caro', userId: 'u3', role: 'member' };
const alquiler: Recurring = {
  id: 'r1', concept: 'Alquiler', categoryId: 'casa', categoryName: 'Casa', methodId: 'cash', methodName: 'Efectivo', cardId: null, paidById: 'ana',
  createdById: 'ana', estimatedMinor: 100000, currencyCode: 'ARS', dateRule: { kind: 'day_of_month', day: 10 }, autoConfirm: false, splitBasis: null,
  scope: 'common', visibility: 'open', startsOn: '2026-11-01', endsOn: null, version: 3, shares: [],
};
const occurrence = (over: Partial<Occurrence> = {}): Occurrence => ({
  id: 'o1', recurringId: 'r1', cycleId: 'cy1', expectedOn: '2026-12-10', estimatedMinor: 100000, status: 'pending', transactionId: null, currencyCode: 'ARS', ...over,
});

const type = async (label: string, text: string) => fireEvent.changeText(await screen.findByLabelText(label), text);
const choose = async (name: string | RegExp) => fireEvent.press(await screen.findByRole('radio', { name }));
const press = async (name: string) => fireEvent.press(await screen.findByRole('button', { name }));
const open = () => renderScreen(() => null, { 'fijo/confirmar/[id]': Confirmar }, '/fijo/confirmar/o1');

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(useSession).mockReturnValue({ status: 'signed-in', userId: 'u1', retry: async () => {} });
  jest.mocked(fetchMembers).mockResolvedValue({ name: 'Casa', basis: 'equal', splitVersion: 1, members: [ana, caro] });
  jest.mocked(fetchHouseholdInfo).mockResolvedValue({
    currencyCode: 'ARS', exponent: 2, today: '2026-12-03', period: { startsOn: '2026-11-25', endsOn: '2026-12-24' },
  });
  jest.mocked(fetchRecurring).mockResolvedValue([alquiler]);
  jest.mocked(fetchOccurrence).mockResolvedValue(occurrence());
  jest.mocked(confirmOccurrence).mockResolvedValue({ purchaseId: 'o1', version: 2, countsIn: { startsOn: '2026-11-25', endsOn: '2026-12-24' } });
});

test('muestra el fijo, su fecha esperada y la estimación precargada', async () => {
  await open();
  expect(await screen.findByText('Alquiler')).toBeTruthy();
  expect(screen.getByText(new RegExp(formatDate('2026-12-10')))).toBeTruthy();
  expect(screen.getByDisplayValue('1.000,00')).toBeTruthy();
});

test('un fijo en una moneda sin decimales se confirma en esa moneda', async () => {
  jest.mocked(fetchRecurring).mockResolvedValue([{ ...alquiler, currencyCode: 'CLP' }]);
  jest.mocked(fetchOccurrence).mockResolvedValue(occurrence({ currencyCode: 'CLP' }));
  await open();
  expect(await screen.findByDisplayValue('100.000')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Moneda: CLP' })).toBeTruthy();
});

const pickCurrency = async (option: string) => {
  await fireEvent.press(await screen.findByRole('button', { name: /^Moneda: / }));
  await choose(option);
};
const DOLLAR = 'USD · Dólar estadounidense';

test('si otro cambia la moneda del fijo mientras se confirma, lo escrito no pasa a la nueva', async () => {
  const { client } = await open();
  await type(es.recurring.amountThisTime, '1.200,00');
  await choose(es.settings.on);
  jest.mocked(fetchOccurrence).mockResolvedValue(occurrence({ currencyCode: 'USD', estimatedMinor: 5000 }));
  await act(async () => { await client.invalidateQueries(); });
  expect(await screen.findByDisplayValue('50,00')).toBeTruthy();
  expect(screen.getByText(es.expenses.changedWhileEditing)).toBeTruthy();
  await press(es.recurring.confirmNow);
  await waitFor(() => expect(confirmOccurrence).toHaveBeenCalledWith({ occurrenceId: 'o1', amount: 5000, currencyCode: 'USD' }));
});

test('en otra moneda el monto se escribe de nuevo y no toca la estimación', async () => {
  await open();
  await pickCurrency(DOLLAR);
  expect(screen.getByLabelText(es.recurring.amountThisTime).props.value).toBe('');
  expect(screen.queryByText(es.expenses.amountInvalid)).toBeNull();
  expect(screen.getByRole('button', { name: es.recurring.confirmNow })).toBeDisabled();
  await type(es.recurring.amountThisTime, '1.000,00');
  expect(screen.queryByText(es.recurring.updateEstimate)).toBeNull();
  await press(es.recurring.confirmNow);
  await waitFor(() => expect(confirmOccurrence).toHaveBeenCalledWith({ occurrenceId: 'o1', amount: 100000, currencyCode: 'USD' }));
});

test('volver a la moneda del fijo repone la estimación', async () => {
  await open();
  await pickCurrency(DOLLAR);
  await pickCurrency('ARS · Peso argentino');
  expect(screen.getByDisplayValue('1.000,00')).toBeTruthy();
  await press(es.recurring.confirmNow);
  await waitFor(() => expect(confirmOccurrence).toHaveBeenCalledWith({ occurrenceId: 'o1', amount: 100000, currencyCode: 'ARS' }));
});

test('confirmar sin tocar nada manda lo que se ve, vuelve y avisa', async () => {
  await open();
  await press(es.recurring.confirmNow);
  await waitFor(() => expect(confirmOccurrence).toHaveBeenCalledWith({ occurrenceId: 'o1', amount: 100000, currencyCode: 'ARS' }));
  expect(await screen.findByText(es.expenses.saved)).toBeTruthy();
  expect(screen.queryByRole('button', { name: es.expenses.done })).toBeNull();
});

test('con otro monto pregunta si cambia la estimación (por defecto no) y lo manda', async () => {
  await open();
  await type(es.recurring.amountThisTime, '1.200,00');
  expect(await screen.findByText(es.recurring.updateEstimate)).toBeTruthy();
  await press(es.recurring.confirmNow);
  await waitFor(() => expect(confirmOccurrence).toHaveBeenCalledWith({ occurrenceId: 'o1', amount: 120000, currencyCode: 'ARS' }));
});

test('eligiendo que sí cambia la estimación, manda updateEstimate', async () => {
  await open();
  await type(es.recurring.amountThisTime, '1.200,00');
  await choose(es.settings.on);
  await press(es.recurring.confirmNow);
  await waitFor(() => expect(confirmOccurrence).toHaveBeenCalledWith({ occurrenceId: 'o1', amount: 120000, currencyCode: 'ARS', updateEstimate: true }));
});

test('sin cambiar el monto no pregunta por la estimación', async () => {
  await open();
  await screen.findByText('Alquiler');
  expect(screen.queryByText(es.recurring.updateEstimate)).toBeNull();
});

test('un monto inválido o en cero no deja confirmar', async () => {
  await open();
  await type(es.recurring.amountThisTime, '0');
  expect(await screen.findByRole('button', { name: es.recurring.confirmNow })).toBeDisabled();
});

test('un error de regla muestra su motivo y deja confirmar de nuevo', async () => {
  jest.mocked(confirmOccurrence).mockRejectedValueOnce(new ApiError('rule', { reason: 'archived' }));
  await open();
  await press(es.recurring.confirmNow);
  expect(await screen.findByText(es.errors.reasons.archived)).toBeTruthy();
  expect(screen.getByRole('button', { name: es.recurring.confirmNow })).toBeEnabled();
});

test('una ocurrencia ya confirmada o salteada no se confirma', async () => {
  jest.mocked(fetchOccurrence).mockResolvedValue(occurrence({ status: 'skipped' }));
  await open();
  expect(await screen.findByText(es.errors.reasons.occurrence_done)).toBeTruthy();
  expect(screen.queryByRole('button', { name: es.recurring.confirmNow })).toBeNull();
});

test('un miembro común no confirma el fijo de otro', async () => {
  jest.mocked(useSession).mockReturnValue({ status: 'signed-in', userId: 'u3', retry: async () => {} });
  await open();
  await screen.findByText('Alquiler');
  expect(screen.queryByRole('button', { name: es.recurring.confirmNow })).toBeNull();
});

test('un pendiente que ya no está lo dice y deja volver', async () => {
  jest.mocked(fetchOccurrence).mockResolvedValue(null);
  await open();
  expect(await screen.findByText(es.recurring.gone)).toBeTruthy();
  expect(screen.getAllByRole('button', { name: es.nav.back })).toHaveLength(2);
});
