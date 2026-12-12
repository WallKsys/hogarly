import { act, fireEvent, screen } from '@testing-library/react-native';
import { fetchHouseholdInfo } from '@/features/expenses/api';
import { cancelPayment, confirmPayment, fetchPayments, rejectPayment, undoConfirmation, updatePayment, type Payment } from '@/features/payments/api';
import { PaymentCard } from '@/features/payments/PaymentCard';
import { PaymentsSection } from '@/features/payments/PaymentsSection';
import { useSession } from '@/features/auth/SessionProvider';
import { es } from '@/i18n/es';
import { ApiError } from '@/lib/api';
import { renderScreen } from '@/test/renderScreen';

jest.mock('@/lib/supabase', () => ({ supabase: {} }));
jest.mock('@/features/auth/SessionProvider', () => ({ useSession: jest.fn() }));
jest.mock('@/features/expenses/api', () => ({ ...jest.requireActual('@/features/expenses/api'), fetchHouseholdInfo: jest.fn() }));
jest.mock('@/features/payments/api', () => ({
  ...jest.requireActual('@/features/payments/api'), fetchPayments: jest.fn(), confirmPayment: jest.fn(), rejectPayment: jest.fn(),
  cancelPayment: jest.fn(), undoConfirmation: jest.fn(), updatePayment: jest.fn(),
}));

const person = (id: string, name: string) => ({ id, name, userId: `u-${id}`, active: true, guardianId: null });
const people = [person('ana', 'Ana'), person('beto', 'Beto'), person('caro', 'Caro')];
const payment = (over: Partial<Payment> = {}): Payment => ({
  currencyCode: 'ARS',
  id: 'p1', fromId: 'beto', toId: 'ana', amountMinor: 5000, paidOn: '2026-12-10', note: null, status: 'pending', version: 3,
  rejectionNote: null, resolvedAt: null, ...over,
});
const LINE = es.payments.line('Beto', 'Ana', 'ARS 50,00');

const section = (meId: string) => renderScreen(() => <PaymentsSection meId={meId} people={people} />);
const card = (meId: string, over: Partial<Payment> = {}) => renderScreen(() => <PaymentCard payment={payment(over)} meId={meId} people={people} />);
const press = async (name: string) => act(async () => { await fireEvent.press(screen.getByRole('button', { name })); });
const button = (name: string) => screen.queryByRole('button', { name });

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(useSession).mockReturnValue({ status: 'signed-in', userId: 'u1', retry: async () => {} });
  jest.mocked(fetchHouseholdInfo).mockResolvedValue({
    currencyCode: 'ARS', exponent: 2, today: '2026-12-12', period: { startsOn: '2026-11-25', endsOn: '2026-12-24' },
  });
  jest.mocked(fetchPayments).mockResolvedValue([]);
  for (const op of [confirmPayment, rejectPayment, cancelPayment, undoConfirmation, updatePayment]) jest.mocked(op).mockResolvedValue({ version: 4 });
});
afterEach(async () => { for (let i = 0; i < 50; i++) await Promise.resolve(); });

test('quien confirma por otro lee a nombre de quién', async () => {
  const withFund = [...people, { id: 'fondo', name: 'Fondo', userId: null, active: true, guardianId: 'ana' }];
  await renderScreen(() => <PaymentCard payment={payment({ toId: 'fondo' })} meId="ana" people={withFund} />);
  expect(await screen.findByRole('button', { name: es.payments.confirm('Fondo') })).toBeTruthy();
  expect(button(es.payments.reject('Fondo'))).toBeTruthy();
  expect(button(es.payments.confirm(null))).toBeNull();
});

test('quien cobra ve confirmar y rechazar, y confirma con la versión que vio', async () => {
  await card('ana');
  expect(await screen.findByText(LINE)).toBeTruthy();
  expect(screen.getByText(new RegExp(es.payments.pending))).toBeTruthy();
  expect(button(es.payments.edit)).toBeNull();
  await press(es.payments.confirm(null));
  expect(confirmPayment).toHaveBeenCalledWith({ paymentId: 'p1', version: 3 });
});

test('rechazar pide una nota', async () => {
  await card('ana');
  await screen.findByText(LINE);
  await press(es.payments.reject(null));
  await press(es.payments.rejectSend);
  expect(rejectPayment).not.toHaveBeenCalled();
  await act(async () => { await fireEvent.changeText(screen.getByLabelText(es.payments.rejectNote), ' No llegó '); });
  await press(es.payments.rejectSend);
  expect(rejectPayment).toHaveBeenCalledWith({ paymentId: 'p1', version: 3, note: 'No llegó' });
});

test('quien paga edita y cancela; cancelar pregunta primero', async () => {
  await card('beto');
  await screen.findByText(LINE);
  expect(button(es.payments.confirm(null))).toBeNull();
  await press(es.payments.cancel);
  expect(screen.getByText(es.payments.cancelAsk)).toBeTruthy();
  expect(cancelPayment).not.toHaveBeenCalled();
  await press(es.payments.cancelYes);
  expect(cancelPayment).toHaveBeenCalledWith({ paymentId: 'p1', version: 3 });
});

test('editar abre el formulario con lo guardado', async () => {
  await card('beto', { note: 'efectivo' });
  await screen.findByText(LINE);
  await press(es.payments.edit);
  expect((await screen.findByLabelText(es.payments.amount)).props.value).toBe('50,00');
  await press(es.payments.save);
  expect(updatePayment).toHaveBeenCalledWith({ paymentId: 'p1', version: 3, amount: 5000, paidOn: '2026-12-10', note: 'efectivo' });
});

test('quien cobra puede deshacer una confirmación; quien pagó no', async () => {
  await card('ana', { status: 'confirmed' });
  await screen.findByText(LINE);
  await press(es.payments.undo);
  expect(undoConfirmation).toHaveBeenCalledWith({ paymentId: 'p1', version: 3 });
});

test('un tercero ve el pago sin botones', async () => {
  await card('caro');
  await screen.findByText(LINE);
  expect(screen.queryAllByRole('button')).toEqual([]);
});

test('si alguien lo cambió antes, lo dice', async () => {
  jest.mocked(confirmPayment).mockRejectedValue(new ApiError('stale'));
  await card('ana');
  await screen.findByText(LINE);
  await press(es.payments.confirm(null));
  expect(await screen.findByText(es.errors.stale)).toBeTruthy();
});

test('sin señal lo dice', async () => {
  jest.mocked(confirmPayment).mockRejectedValue(new ApiError('unexpected', { noSignal: true }));
  await card('ana');
  await screen.findByText(LINE);
  await press(es.payments.confirm(null));
  expect(await screen.findByText(es.payments.needsSignal)).toBeTruthy();
});

test('la sección junta lo que espera mi acción y mis rechazados recientes', async () => {
  jest.mocked(fetchPayments).mockResolvedValue([
    payment(),
    payment({ id: 'p2', amountMinor: 700, status: 'rejected', rejectionNote: 'No llegó', resolvedAt: new Date().toISOString() }),
    payment({ id: 'p3', amountMinor: 900, status: 'rejected', rejectionNote: 'Vieja', resolvedAt: '2020-01-01T00:00:00Z' }),
    payment({ id: 'p4', amountMinor: 1100, status: 'confirmed' }),
    payment({ id: 'p5', amountMinor: 1300, fromId: 'caro' }),
  ]);
  await section('beto');
  expect(await screen.findByText(es.payments.title)).toBeTruthy();
  expect(screen.getByText(LINE)).toBeTruthy();
  expect(screen.getByText(new RegExp(es.payments.rejected('No llegó')))).toBeTruthy();
  expect(screen.queryByText(/Vieja/)).toBeNull();
  expect(screen.queryByText(es.payments.line('Beto', 'Ana', '$11'))).toBeNull();
  expect(screen.queryByText(es.payments.line('Caro', 'Ana', '$13'))).toBeNull();
});

test('sin nada que mostrar no hay sección', async () => {
  await section('beto');
  await act(async () => { await Promise.resolve(); });
  expect(screen.queryByText(es.payments.title)).toBeNull();
});

test('un pago en otra moneda se muestra y se edita en la suya', async () => {
  await card('beto', { currencyCode: 'USD', amountMinor: 2050 });
  expect(await screen.findByText(es.payments.line('Beto', 'Ana', 'USD 20,50'))).toBeTruthy();
  await press(es.payments.edit);
  expect((await screen.findByLabelText(es.payments.amount)).props.value).toBe('20,50');
  expect(screen.getByText('USD')).toBeTruthy();
  await press(es.payments.save);
  expect(updatePayment).toHaveBeenCalledWith({ paymentId: 'p1', version: 3, amount: 2050, paidOn: '2026-12-10' });
});
