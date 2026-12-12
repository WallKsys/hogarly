import { act, fireEvent, screen } from '@testing-library/react-native';
import { fetchHouseholdInfo } from '@/features/expenses/api';
import { registerPayment, updatePayment, type Payment } from '@/features/payments/api';
import { PaymentForm } from '@/features/payments/PaymentForm';
import { useSession } from '@/features/auth/SessionProvider';
import { es } from '@/i18n/es';
import { ApiError } from '@/lib/api';
import { renderScreen } from '@/test/renderScreen';

jest.mock('@/lib/supabase', () => ({ supabase: {} }));
jest.mock('@/features/auth/SessionProvider', () => ({ useSession: jest.fn() }));
jest.mock('@/features/expenses/api', () => ({ ...jest.requireActual('@/features/expenses/api'), fetchHouseholdInfo: jest.fn() }));
jest.mock('@/features/payments/api', () => ({ ...jest.requireActual('@/features/payments/api'), registerPayment: jest.fn(), updatePayment: jest.fn() }));

const done = jest.fn();
const open = (payment?: Payment, currencyCode = 'ARS') => renderScreen(() => (
  <PaymentForm fromId="m-beto" toId="m-ana" suggestedMinor={1234500} currencyCode={currencyCode} payment={payment} onDone={done} />
));
const press = async (name: string) => act(async () => { await fireEvent.press(screen.getByRole('button', { name })); });
const type = async (label: string, text: string) => act(async () => { await fireEvent.changeText(screen.getByLabelText(label), text); });

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(useSession).mockReturnValue({ status: 'signed-in', userId: 'u1', retry: async () => {} });
  jest.mocked(fetchHouseholdInfo).mockResolvedValue({
    currencyCode: 'ARS', exponent: 2, today: '2026-12-12', period: { startsOn: '2026-11-25', endsOn: '2026-12-24' },
  });
  jest.mocked(registerPayment).mockResolvedValue({ paymentId: 'x', version: 1, status: 'pending' });
  jest.mocked(updatePayment).mockResolvedValue({ version: 2 });
});
afterEach(async () => { for (let i = 0; i < 50; i++) await Promise.resolve(); });

test('viene con la deuda como monto y la fecha de hoy', async () => {
  await open();
  expect((await screen.findByLabelText(es.payments.amount)).props.value).toBe('12.345,00');
  await press(es.payments.save);
  expect(registerPayment).toHaveBeenCalledWith({
    id: expect.any(String), fromId: 'm-beto', toId: 'm-ana', amount: 1234500, paidOn: '2026-12-12', currencyCode: 'ARS',
  });
  expect(done).toHaveBeenCalledWith('pending');
});

test('con otro monto y una nota', async () => {
  await open();
  await screen.findByLabelText(es.payments.amount);
  await type(es.payments.amount, '100');
  await type(es.payments.note, ' efectivo ');
  await press(es.payments.save);
  expect(registerPayment).toHaveBeenCalledWith(expect.objectContaining({ amount: 10000, note: 'efectivo' }));
});

test('sin un monto válido no se puede guardar', async () => {
  await open();
  await screen.findByLabelText(es.payments.amount);
  for (const bad of ['', '0', 'abc']) {
    await type(es.payments.amount, bad);
    await press(es.payments.save);
  }
  expect(registerPayment).not.toHaveBeenCalled();
});

test('sin señal avisa que los pagos necesitan conexión', async () => {
  jest.mocked(registerPayment).mockRejectedValue(new ApiError('unexpected', { noSignal: true }));
  await open();
  await screen.findByLabelText(es.payments.amount);
  await press(es.payments.save);
  expect(await screen.findByText(es.payments.needsSignal)).toBeTruthy();
  expect(done).not.toHaveBeenCalled();
});

test('editar manda la versión y conserva la fecha y la nota', async () => {
  await open({
    id: 'p1', fromId: 'm-beto', toId: 'm-ana', amountMinor: 5000, currencyCode: 'ARS', paidOn: '2026-12-01', note: 'transferencia', status: 'pending',
    version: 3, rejectionNote: null, resolvedAt: null,
  });
  expect((await screen.findByLabelText(es.payments.amount)).props.value).toBe('50,00');
  await press(es.payments.save);
  expect(updatePayment).toHaveBeenCalledWith({ paymentId: 'p1', version: 3, amount: 5000, paidOn: '2026-12-01', note: 'transferencia' });
});

test('el pago de una deuda en otra moneda se escribe y se registra en ella', async () => {
  await open(undefined, 'USD');
  await screen.findByLabelText(es.payments.amount);
  expect(screen.getByText('USD')).toBeTruthy();
  await type(es.payments.amount, '20,50');
  await press(es.payments.save);
  expect(registerPayment).toHaveBeenCalledWith(expect.objectContaining({ amount: 2050, currencyCode: 'USD' }));
});

test('volver cierra sin guardar', async () => {
  await open();
  await screen.findByLabelText(es.payments.amount);
  await press(es.payments.back);
  expect(done).toHaveBeenCalled();
  expect(registerPayment).not.toHaveBeenCalled();
});
