import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import type { Input } from '@/domain/api';
import { enqueue, markRejected, type OutboxItem } from '@/domain/outbox';
import { useSession } from '@/features/auth/SessionProvider';
import { createPurchase, fetchHouseholdInfo } from '@/features/expenses/api';
import Lista from '../../../app/no-enviados';
import { OutboxBanner } from '@/features/outbox/OutboxBanner';
import { es } from '@/i18n/es';
import { ApiError } from '@/lib/api';
import { saveOutbox } from '@/offline/storage';
import { readBehindInfo } from '@/test/info';
import { renderScreen } from '@/test/renderScreen';
import { Screen } from '@/ui/controls';

jest.mock('@/lib/supabase', () => ({ supabase: {} }));
jest.mock('@/features/auth/SessionProvider', () => ({ useSession: jest.fn() }));
jest.mock('@/features/expenses/api', () => ({ ...jest.requireActual('@/features/expenses/api'), fetchHouseholdInfo: jest.fn(), createPurchase: jest.fn() }));

const id = (n: number) => `a000000${n}-0000-4000-8000-000000000000`;
const purchase = (n: number, concept?: string): Input<'createPurchase'> => ({
  id: id(n), purchasedOn: '2026-12-03', methodId: id(8), categoryId: id(9), amount: { kind: 'total', minor: 125050 }, split: { scope: 'common' },
  ...(concept && { concept }),
});
const seed = (items: { n: number; concept?: string; rejected?: boolean }[]) => saveOutbox('u1', items.reduce<OutboxItem[]>((list, { n, concept, rejected }) => {
  const next = enqueue(list, { op: 'createPurchase', input: purchase(n, concept) }, '2026-12-12T10:00:00.000Z');
  return rejected ? markRejected(next, id(n), { key: 'rule', reason: 'future_date' }) : next;
}, []));
const noSignal = () => new ApiError('unexpected', { noSignal: true });

const Banner = () => <Screen title="Gastos"><OutboxBanner /></Screen>;
const open = (url = '/pantalla') => (url === '/pantalla' ? renderScreen(Banner, { 'no-enviados': Lista }) : renderScreen(Lista));
const press = async (name: string) => fireEvent.press(await screen.findByRole('button', { name }));

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(useSession).mockReturnValue({ status: 'signed-in', userId: 'u1', retry: async () => {} });
  jest.mocked(fetchHouseholdInfo).mockResolvedValue({
    currencyCode: 'ARS', exponent: 2, today: '2026-12-12', period: { startsOn: '2026-11-25', endsOn: '2026-12-24' },
  });
  jest.mocked(createPurchase).mockRejectedValue(noSignal());
});

// La cola termina de guardar en segundo plano: que no pise lo que siembra la prueba siguiente.
afterEach(async () => { for (let i = 0; i < 50; i++) await Promise.resolve(); });

test('cómo se envía lo cargado sin señal está detrás de la i', async () => {
  await renderScreen(Lista);
  await readBehindInfo(es.info.outbox, es.outbox.help);
});

describe('el aviso', () => {
  test('sin pendientes no hay aviso', async () => {
    await open();
    expect(screen.queryByText(/esperando señal/)).toBeNull();
    expect(screen.queryByText(/no se pudieron enviar/)).toBeNull();
  });

  test('con gastos esperando dice cuántos, y los rechazados van aparte', async () => {
    await seed([{ n: 1 }, { n: 2 }]);
    await open();
    expect(await screen.findByText(es.outbox.waitingBanner(2))).toBeTruthy();
    expect(screen.queryByText(/no se pudieron enviar/)).toBeNull();
  });
});

describe('la pantalla', () => {
  test('sin nada dice que no hay nada sin enviar', async () => {
    await open('/no-enviados');
    expect(await screen.findByText(es.outbox.empty)).toBeTruthy();
  });

  test('cada fila muestra concepto, monto, fecha y estado; el rechazado, su motivo', async () => {
    await seed([{ n: 1, concept: 'Verdulería' }, { n: 2, rejected: true }]);
    await open('/no-enviados');
    expect(await screen.findByText('Verdulería')).toBeTruthy();
    expect(screen.getByText(new RegExp(es.outbox.waiting))).toBeTruthy();
    expect(await screen.findByText(es.outbox.noConcept)).toBeTruthy();
    expect(await screen.findByText(new RegExp(es.errors.reasons.future_date))).toBeTruthy();
    expect((await screen.findAllByText(/1\.250,50/)).length).toBe(2);
  });

  test('cada gasto sin enviar es una tarjeta con su importe aparte y sus acciones', async () => {
    await seed([{ n: 2, concept: 'Verdulería', rejected: true }]);
    await open('/no-enviados');
    expect(await screen.findByText('Verdulería')).toBeTruthy();
    expect(await screen.findByText('ARS 1.250,50')).toBeTruthy();
    expect(screen.getByRole('button', { name: es.outbox.retry })).toBeTruthy();
    expect(screen.getByRole('button', { name: es.outbox.discard })).toBeTruthy();
  });

  test('cada gasto sin enviar dice su moneda; sin ella, la del hogar', async () => {
    await saveOutbox('u1', enqueue(enqueue([], { op: 'createPurchase', input: { ...purchase(1, 'Hotel'), currencyCode: 'USD' } }, '2026-12-12T10:00:00.000Z'),
      { op: 'createPurchase', input: purchase(2, 'Pan') }, '2026-12-12T10:00:00.000Z'));
    await open('/no-enviados');
    expect(await screen.findByText('USD 1.250,50')).toBeTruthy();
    expect(await screen.findByText('ARS 1.250,50')).toBeTruthy();
  });

  test('"Enviar ahora" vuelve a intentar todo', async () => {
    await seed([{ n: 1 }]);
    await open('/no-enviados');
    await screen.findByText(es.outbox.noConcept);
    jest.mocked(createPurchase).mockClear();
    await press(es.outbox.sendNow);
    await waitFor(() => expect(createPurchase).toHaveBeenCalledTimes(1));
  });

  test('"Reintentar" de un rechazado lo vuelve a mandar', async () => {
    await seed([{ n: 1, rejected: true }]);
    jest.mocked(createPurchase).mockResolvedValue({ purchaseId: id(1), version: 1, countsIn: { startsOn: '2026-11-25', endsOn: '2026-12-24' } });
    await open('/no-enviados');
    await press(es.outbox.retry);
    await waitFor(() => expect(createPurchase).toHaveBeenCalledTimes(1));
    expect(await screen.findByText(es.outbox.empty)).toBeTruthy();
  });

  test('"Descartar" pregunta y recién ahí lo saca', async () => {
    await seed([{ n: 1, rejected: true }]);
    await open('/no-enviados');
    await press(es.outbox.discard);
    expect(await screen.findByText(es.outbox.discardAsk)).toBeTruthy();
    expect(screen.queryByText(es.outbox.empty)).toBeNull();
    await press(es.outbox.discardYes);
    expect(await screen.findByText(es.outbox.empty)).toBeTruthy();
    expect(createPurchase).not.toHaveBeenCalled();
  });
});

// Va al final: navegar deja la ruta abierta para las pruebas que siguen.
describe('del aviso a la pantalla', () => {
  test('un rechazado se avisa por separado y el aviso lleva a la pantalla', async () => {
    jest.mocked(createPurchase).mockRejectedValue(new ApiError('rule', { reason: 'future_date' }));
    await seed([{ n: 1 }]);
    await open();
    fireEvent.press(await screen.findByText(es.outbox.rejectedBanner(1)));
    expect(await screen.findByRole('button', { name: es.outbox.sendNow })).toBeTruthy();
  });
});
