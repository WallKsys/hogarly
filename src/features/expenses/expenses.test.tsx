import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import Detalle from '../../../app/gasto/[id]';
import Gastos from '../../../app/(tabs)/gastos';
import type { Member } from '@/domain/permissions';
import { useSession } from '@/features/auth/SessionProvider';
import {
  deletePurchase, fetchCycles, fetchExpenses, fetchHouseholdInfo, fetchPurchase, fetchRefundsOf, moveToNextStatement, updatePurchase, type Expense,
} from '@/features/expenses/api';
import { fetchCategories } from '@/features/household/categories';
import { fetchMembers } from '@/features/members/api';
import { fetchMethods, type Method } from '@/features/payment-methods/api';
import { es } from '@/i18n/es';
import { ApiError } from '@/lib/api';
import { openRow, pick } from '@/test/form';
import { readInScreenHelp } from '@/test/info';
import { renderScreen } from '@/test/renderScreen';
import { palettes } from '@/ui/theme';

jest.mock('@/lib/supabase', () => ({ supabase: {} }));
jest.mock('@/features/auth/SessionProvider', () => ({ useSession: jest.fn() }));
jest.mock('@/features/members/api', () => ({ ...jest.requireActual('@/features/members/api'), fetchMembers: jest.fn() }));
jest.mock('@/features/household/categories', () => ({ ...jest.requireActual('@/features/household/categories'), fetchCategories: jest.fn() }));
jest.mock('@/features/payment-methods/api', () => ({ ...jest.requireActual('@/features/payment-methods/api'), fetchMethods: jest.fn() }));
jest.mock('@/features/expenses/api', () => ({
  ...jest.requireActual('@/features/expenses/api'),
  fetchExpenses: jest.fn(), fetchPurchase: jest.fn(), fetchRefundsOf: jest.fn(), fetchCycles: jest.fn(), fetchHouseholdInfo: jest.fn(),
  updatePurchase: jest.fn(), deletePurchase: jest.fn(), moveToNextStatement: jest.fn(),
}));

const ana: Member = { id: 'ana', name: 'Ana', kind: 'person', userId: 'u1', role: 'admin', guardianId: null, weight: 1 };
const beto: Member = { ...ana, id: 'beto', name: 'Beto', userId: 'u2', role: 'member' };
const caro: Member = { ...ana, id: 'caro', name: 'Caro', userId: 'u3', role: 'member' };
const visa: Method = {
  id: 'visa', name: 'Visa', payerId: 'ana', splitMode: 'household_rule', assignedId: null, installments: true,
  closing: { kind: 'day_of_month', day: 20 }, due: { kind: 'day_of_month', day: 5 }, hasStatements: true, cards: [], version: 1,
};
const cash: Method = { ...visa, id: 'cash', name: 'Efectivo', payerId: null, installments: false, closing: null, due: null, hasStatements: false };

const cuota = (n: number, over: Partial<Expense> = {}): Expense => ({
  currencyCode: 'ARS',
  id: `t${n}`, purchaseId: 'p1', concept: 'Heladera', categoryId: 'casa', categoryName: 'Casa', methodId: 'visa', methodName: 'Visa',
  amountMinor: 3333, purchasedOn: '2026-12-03', installmentNumber: n, installmentCount: 3, scope: 'common', visibility: 'open',
  paidById: 'ana', createdById: 'ana', cycleId: 'cy1', shares: [{ memberId: 'ana', amountMinor: 1667 }, { memberId: 'beto', amountMinor: 1666 }],
  version: 4, shifted: false, isRefund: false, refundOfId: null, ...over,
});
const single = (over: Partial<Expense> = {}) => cuota(1, { installmentCount: 1, amountMinor: 1000, methodId: 'cash', methodName: 'Efectivo', ...over });

const refundRow = (over: Partial<Expense> = {}): Expense => single({
  id: 'r1', purchaseId: 'p9', concept: 'Devolución', amountMinor: -500, isRefund: true, refundOfId: 'p1', installmentCount: 1,
  shares: [{ memberId: 'ana', amountMinor: -250 }, { memberId: 'beto', amountMinor: -250 }], ...over,
});

/** El botón de guardar dice qué guarda. */
const SAVE = new RegExp(`^(${es.expenses.saveExpense}|${es.expenses.saveRefund})$`);
const press = async (name: string | RegExp) => fireEvent.press(await screen.findByRole('button', { name }));
const choose = async (name: string) => fireEvent.press(await screen.findByRole('radio', { name }));
const asMe = (user: 'u1' | 'u2' | 'u3') => jest.mocked(useSession).mockReturnValue({ status: 'signed-in', userId: user, retry: async () => {} });

beforeEach(() => {
  jest.clearAllMocks();
  asMe('u1');
  jest.mocked(fetchMembers).mockResolvedValue({ name: 'Casa', basis: 'equal', splitVersion: 1, members: [ana, beto, caro] });
  jest.mocked(fetchCategories).mockResolvedValue([{ id: 'comida', name: 'Comida' }, { id: 'casa', name: 'Casa' }]);
  jest.mocked(fetchMethods).mockResolvedValue([visa, cash]);
  jest.mocked(fetchHouseholdInfo).mockResolvedValue({
    currencyCode: 'ARS', exponent: 2, today: '2026-12-03', period: { startsOn: '2026-11-25', endsOn: '2026-12-24' },
  });
  jest.mocked(fetchCycles).mockResolvedValue([
    { id: 'cy0', seq: 0, startsOn: '2026-10-25', endsOn: '2026-11-24' },
    { id: 'cy1', seq: 1, startsOn: '2026-11-25', endsOn: '2026-12-24' },
    { id: 'cy2', seq: 2, startsOn: '2026-12-25', endsOn: '2027-01-24' },
  ]);
  jest.mocked(fetchExpenses).mockResolvedValue([cuota(2), single({ id: 'secreto', purchaseId: 'p2', concept: 'Regalo', visibility: 'private', createdById: 'beto' })]);
  jest.mocked(fetchPurchase).mockResolvedValue([cuota(1), cuota(2), cuota(3)]);
  jest.mocked(fetchRefundsOf).mockResolvedValue([]);
  jest.mocked(deletePurchase).mockResolvedValue(null);
  jest.mocked(updatePurchase).mockResolvedValue({ version: 5 });
  jest.mocked(moveToNextStatement).mockResolvedValue({ version: 5 });
});

const openDetail = (id = 'p1') => renderScreen(Gastos, { 'gasto/[id]': Detalle }, `/gasto/${id}`);

describe('la lista', () => {
  test('muestra los gastos del período en curso, con la cuota y un aviso en lo privado', async () => {
    await renderScreen(Gastos);
    expect(await screen.findByText(/^Heladera/)).toBeTruthy();
    expect(screen.getByText(/ARS 33,33/)).toBeTruthy();
    expect(screen.getByText(/2\/3/)).toBeTruthy();
    expect(screen.getByText(/Regalo/)).toBeTruthy();
    expect(screen.getAllByText(new RegExp(es.expenses.private)).length).toBe(1);
    expect(fetchExpenses).toHaveBeenCalledWith('cy1');
  });

  test('los movimientos se agrupan por día, con el importe aparte', async () => {
    await renderScreen(Gastos);
    expect(await screen.findByRole('header', { name: es.expenses.today })).toBeTruthy();
    expect(screen.getByText('ARS 33,33')).toBeTruthy();
    expect(screen.getByText(/2\/3/)).toBeTruthy();
  });

  test('"Hoy" sale del reloj del celular cuando lo guardado es de ayer', async () => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-12-04T15:00:00Z'));
    jest.mocked(fetchHouseholdInfo).mockResolvedValue({
      currencyCode: 'ARS', exponent: 2, today: '2026-12-03', period: { startsOn: '2026-11-25', endsOn: '2026-12-24' },
      timeZone: 'America/Argentina/Buenos_Aires',
    });
    await renderScreen(Gastos);
    expect(await screen.findByRole('header', { name: es.expenses.yesterday })).toBeTruthy();
    expect(screen.queryByRole('header', { name: es.expenses.today })).toBeNull();
    jest.useRealTimers();
  });

  test('si quien pagó ya no está en el hogar, la nota lo dice', async () => {
    jest.mocked(fetchExpenses).mockResolvedValue([single({ id: 'z', purchaseId: 'p9', paidById: 'ya-no-esta' })]);
    await renderScreen(Gastos);
    expect(await screen.findByText(es.expenses.paidNote(es.balances.exMember))).toBeTruthy();
  });

  test('mientras no se leen los miembros la fila no dice quién pagó', async () => {
    jest.mocked(fetchMembers).mockReturnValue(new Promise(() => {}));
    jest.mocked(fetchExpenses).mockResolvedValue([single({ id: 'w', purchaseId: 'p8' })]);
    await renderScreen(Gastos);
    expect(await screen.findByText('Casa · Común')).toBeTruthy();
    expect(screen.queryByText(/^pagó /)).toBeNull();
  });

  test('un reintegro y un gasto privado conservan signo y etiqueta', async () => {
    jest.mocked(fetchExpenses).mockResolvedValue([refundRow({ visibility: 'private' })]);
    await renderScreen(Gastos);
    expect(await screen.findByText('ARS -5,00')).toBeTruthy();
    expect(await screen.findByText(`Casa · Común · ${es.expenses.refund} · ${es.expenses.private}`)).toBeTruthy();
    expect(screen.getByText('cobró Ana')).toBeTruthy();
  });

  test('cada gasto dice categoría y alcance, y a la derecha quién pagó; la cuota va junto al nombre', async () => {
    jest.mocked(fetchExpenses).mockResolvedValue([
      cuota(2), single({ id: 'x', purchaseId: 'p3', concept: null, categoryName: 'Comida', scope: 'partial', paidById: 'beto' }),
      single({ id: 'y', purchaseId: 'p4', concept: 'Gimnasio', scope: 'personal' }),
    ]);
    await renderScreen(Gastos);
    expect(await screen.findByText('Heladera 2/3')).toBeTruthy();
    expect(await screen.findByText('Casa · Común')).toBeTruthy();
    // Sin concepto el nombre es la categoría y no se repite.
    expect(screen.getByText('Comida')).toBeTruthy();
    expect(screen.getByText('Algunas personas')).toBeTruthy();
    expect(screen.getByText('pagó Beto')).toBeTruthy();
    expect(screen.getByText('Casa · Personal')).toBeTruthy();
    expect(screen.getAllByText('pagó Ana').length).toBeGreaterThan(0);
  });

  test('cada gasto es una tarjeta aparte y el reintegro va en verde', async () => {
    jest.mocked(fetchExpenses).mockResolvedValue([single({ concept: 'Cena' }), refundRow()]);
    await renderScreen(Gastos);
    const row = await screen.findByRole('button', { name: 'Cena' });
    expect(StyleSheet.flatten(row.props.style)).toMatchObject({ borderRadius: 20 });
    expect([palettes.light.positive, palettes.dark.positive]).toContain((StyleSheet.flatten(screen.getByText('ARS -5,00').props.style) as { color: string }).color);
  });

  test('sin categorías guardadas la lista se ve igual', async () => {
    jest.mocked(fetchCategories).mockRejectedValue(new Error('sin señal'));
    await renderScreen(Gastos);
    expect(await screen.findByText(/^Heladera/)).toBeTruthy();
    expect(screen.getByText('ARS 33,33')).toBeTruthy();
  });

  test('sin gastos invita a cargar el primero', async () => {
    jest.mocked(fetchExpenses).mockResolvedValue([]);
    await renderScreen(Gastos);
    expect(await screen.findByText(es.expenses.empty)).toBeTruthy();
  });

  test('se puede mirar el período anterior', async () => {
    await renderScreen(Gastos);
    await screen.findByText(/^Heladera/);
    await press(es.expenses.previousPeriod);
    await waitFor(() => expect(fetchExpenses).toHaveBeenCalledWith('cy0'));
  });
});

describe('el detalle', () => {
  test('la ayuda del detalle explica qué no se cambia al editar', async () => {
    await openDetail();
    await screen.findByRole('button', { name: es.expenses.edit });
    await readInScreenHelp(es.expenses.editHelp);
    expect(es.expenses.editHelp).toContain('el medio de pago');
  });

  test('muestra el monto grande, los datos en filas, el reparto en plata y las cuotas', async () => {
    await openDetail();
    expect(await screen.findByText(es.expenses.createdByLabel)).toBeTruthy();
    expect(screen.getByText('ARS 33,33')).toBeTruthy();
    expect(screen.getByText(es.expenses.category)).toBeTruthy();
    expect(screen.getByText(es.expenses.method)).toBeTruthy();
    expect(screen.getByRole('header', { name: es.expenses.split })).toBeTruthy();
    expect(screen.getByText('ARS 16,67')).toBeTruthy();
    expect(screen.getByText('Beto')).toBeTruthy();
    // Todas las filas con su círculo (cinco datos y dos partes): si no, los textos quedan corridos.
    expect(screen.getAllByTestId('circulo')).toHaveLength(7);
    expect(screen.getByRole('radio', { name: '1/3' })).toBeTruthy();
    expect(screen.getByRole('radio', { name: '3/3' })).toBeTruthy();
  });

  test('un miembro común no ve Editar ni Borrar de lo que cargó otro (y sí un administrador lo común)', async () => {
    asMe('u3');
    await openDetail();
    await screen.findByText(es.expenses.createdByLabel);
    expect(screen.queryByRole('button', { name: es.expenses.edit })).toBeNull();
    expect(screen.queryByRole('button', { name: es.expenses.delete })).toBeNull();
  });

  test('el autor sí puede', async () => {
    asMe('u1');
    await openDetail();
    expect(await screen.findByRole('button', { name: es.expenses.edit })).toBeTruthy();
    expect(screen.getByRole('button', { name: es.expenses.delete })).toBeTruthy();
  });

  test('borrar una cuota 2/3 pide el alcance y manda alcance, cuota y la versión que se abrió', async () => {
    await openDetail();
    await choose('2/3');
    await press(es.expenses.delete);
    await choose(es.expenses.scopeFollowing);
    await press(es.expenses.confirmDelete);
    await waitFor(() => expect(deletePurchase).toHaveBeenCalledWith({ purchaseId: 'p1', version: 4, scope: 'following', installmentNumber: 2 }));
  });

  test('una compra de una cuota no pregunta el alcance', async () => {
    jest.mocked(fetchPurchase).mockResolvedValue([single()]);
    await openDetail('p2');
    await press(es.expenses.delete);
    expect(screen.queryByRole('radio', { name: es.expenses.scopeThis })).toBeNull();
    await press(es.expenses.confirmDelete);
    await waitFor(() => expect(deletePurchase).toHaveBeenCalledWith({ purchaseId: 'p2', version: 4, scope: 'all', installmentNumber: 1 }));
  });

  test('si alguien lo cambió antes (stale) avisa y relee', async () => {
    jest.mocked(deletePurchase).mockRejectedValue(new ApiError('stale'));
    jest.mocked(fetchPurchase).mockResolvedValueOnce([single()]).mockResolvedValue([single({ version: 6, concept: 'Cambiado' })]);
    await openDetail('p2');
    await press(es.expenses.delete);
    await press(es.expenses.confirmDelete);
    expect(await screen.findByText(es.errors.stale)).toBeTruthy();
    await waitFor(() => expect(fetchPurchase).toHaveBeenCalledTimes(2));
  });

  test('editar el concepto manda solo lo que cambió, con el alcance elegido', async () => {
    await openDetail();
    await press(es.expenses.edit);
    await choose(es.expenses.scopeAll);
    fireEvent.changeText(await screen.findByLabelText(es.expenses.concept), 'Heladera nueva');
    await press(SAVE);
    await waitFor(() => expect(updatePurchase).toHaveBeenCalledWith({
      purchaseId: 'p1', version: 4, scope: 'all', installmentNumber: 1, changes: { concept: 'Heladera nueva' },
    }));
  });

  test('la fecha se cambia en todas las cuotas y se manda sola', async () => {
    await openDetail();
    await press(es.expenses.edit);
    await choose(es.expenses.scopeAll);
    await pick(es.expenses.date, es.expenses.yesterday);
    await press(SAVE);
    await waitFor(() => expect(updatePurchase).toHaveBeenCalledWith({
      purchaseId: 'p1', version: 4, scope: 'all', installmentNumber: 1, changes: { purchasedOn: '2026-12-02' },
    }));
  });

  test('en "solo esta cuota" no se ofrece la fecha', async () => {
    await openDetail();
    await press(es.expenses.edit);
    await choose(es.expenses.scopeThis);
    expect(screen.queryByText(es.expenses.date)).toBeNull();
  });

  test('abrir Reparto y cerrar sin elegir no cambia el reparto ni traba Guardar', async () => {
    await openDetail();
    await press(es.expenses.edit);
    await openRow(es.expenses.split);
    await press(es.nav.close);
    fireEvent.changeText(await screen.findByLabelText(es.expenses.concept), 'Otra');
    await press(SAVE);
    await waitFor(() => expect(updatePurchase).toHaveBeenCalled());
    expect(jest.mocked(updatePurchase).mock.calls[0]?.[0].changes).toEqual({ concept: 'Otra' });
  });

  test('el reparto elegido al editar se manda', async () => {
    await openDetail();
    await press(es.expenses.edit);
    await pick(es.expenses.split, es.expenses.common);
    await press(SAVE);
    await waitFor(() => expect(updatePurchase).toHaveBeenCalled());
    expect(jest.mocked(updatePurchase).mock.calls[0]?.[0].changes).toEqual({ split: { scope: 'common' } });
  });

  test('cambiar solo la categoría desde la grilla manda solo la categoría', async () => {
    await openDetail();
    await press(es.expenses.edit);
    expect(await screen.findByRole('radio', { name: 'Casa' })).toBeChecked();
    await choose('Comida');
    await press(SAVE);
    await waitFor(() => expect(updatePurchase).toHaveBeenCalled());
    expect(jest.mocked(updatePurchase).mock.calls[0]?.[0].changes).toEqual({ categoryId: 'comida' });
  });

  test('si cambia la versión mientras se edita, avisa y no pisa lo escrito', async () => {
    jest.mocked(updatePurchase).mockRejectedValue(new ApiError('stale'));
    jest.mocked(fetchPurchase).mockResolvedValueOnce([cuota(1), cuota(2), cuota(3)])
      .mockResolvedValue([cuota(1, { version: 6, concept: 'Del otro' }), cuota(2, { version: 6 }), cuota(3, { version: 6 })]);
    await openDetail();
    await press(es.expenses.edit);
    fireEvent.changeText(await screen.findByLabelText(es.expenses.concept), 'Lo mío');
    await press(SAVE);
    expect(await screen.findByText(es.expenses.changedWhileEditing)).toBeTruthy();
    expect(screen.getByLabelText(es.expenses.concept).props.value).toBe('Lo mío');
  });

  test('"Mover al próximo resumen" solo aparece si el medio tiene resúmenes', async () => {
    await openDetail();
    await press(es.expenses.moveNext);
    await waitFor(() => expect(moveToNextStatement).toHaveBeenCalledWith({ purchaseId: 'p1', version: 4, shifted: true }));
  });

  test('en efectivo no hay resúmenes que mover', async () => {
    jest.mocked(fetchPurchase).mockResolvedValue([single()]);
    await openDetail('p2');
    await screen.findByText(es.expenses.edit);
    expect(screen.queryByRole('button', { name: es.expenses.moveNext })).toBeNull();
  });

  test('si lo borran mientras se mira, avisa y vuelve', async () => {
    jest.mocked(fetchPurchase).mockResolvedValue([]);
    await openDetail();
    expect(await screen.findByText(es.expenses.gone)).toBeTruthy();
  });
});

describe('reintegros', () => {
  test('la lista muestra un reintegro con monto negativo y su etiqueta', async () => {
    jest.mocked(fetchExpenses).mockResolvedValue([refundRow()]);
    await renderScreen(Gastos);
    expect(await screen.findByText('Devolución')).toBeTruthy();
    expect(screen.getByText(/ARS -5,00/)).toBeTruthy();
    expect(screen.getByText(new RegExp(es.expenses.refund))).toBeTruthy();
  });

  test('el detalle de una compra lista sus reintegros con el total reintegrado', async () => {
    jest.mocked(fetchRefundsOf).mockResolvedValue([refundRow(), refundRow({ id: 'r2', purchaseId: 'p10', concept: 'Otra', amountMinor: -300 })]);
    await openDetail();
    expect(await screen.findByText(es.expenses.refunds)).toBeTruthy();
    expect(screen.getByText(/Devolución/)).toBeTruthy();
    expect(screen.getByText(es.expenses.refundedTotal('ARS -8,00'))).toBeTruthy();
    expect(screen.queryByText(es.expenses.refundsExceed)).toBeNull();
  });

  test('avisa si los reintegros superan lo que costó la compra', async () => {
    jest.mocked(fetchRefundsOf).mockResolvedValue([refundRow({ amountMinor: -10000 })]);
    await openDetail();
    expect(await screen.findByText(es.expenses.refundsExceed)).toBeTruthy();
  });

  test('en el detalle de un reintegro no se ofrece registrar otro', async () => {
    jest.mocked(fetchPurchase).mockImplementation(async (id) => (id === 'p9' ? [refundRow()] : [cuota(1), cuota(2), cuota(3)]));
    await openDetail('p9');
    expect(await screen.findByText(es.expenses.edit)).toBeTruthy();
    expect(screen.queryByRole('button', { name: es.expenses.registerRefund })).toBeNull();
    expect(screen.getByText(/ARS -5,00/)).toBeTruthy();
  });

  test('un reintegro de una compra que no se ve dice que es de una compra que no ves', async () => {
    jest.mocked(fetchPurchase).mockImplementation(async (id) => (id === 'p9' ? [refundRow()] : []));
    await openDetail('p9');
    expect(await screen.findByText(es.expenses.refundOfHidden)).toBeTruthy();
  });

  test('borrar la compra entera con reintegros pregunta y manda refunds "delete"', async () => {
    jest.mocked(fetchPurchase).mockResolvedValue([single()]);
    jest.mocked(fetchRefundsOf).mockResolvedValue([refundRow(), refundRow({ id: 'r2', purchaseId: 'p10' })]);
    await openDetail('p2');
    await press(es.expenses.delete);
    expect(await screen.findByText(es.expenses.deleteRefundsQuestion(2))).toBeTruthy();
    await press(es.expenses.deleteWithRefunds);
    await waitFor(() => expect(deletePurchase).toHaveBeenCalledWith({ purchaseId: 'p2', version: 4, scope: 'all', installmentNumber: 1, refunds: 'delete' }));
  });

  test('o dejarlos: manda refunds "keep"', async () => {
    jest.mocked(fetchPurchase).mockResolvedValue([single()]);
    jest.mocked(fetchRefundsOf).mockResolvedValue([refundRow()]);
    await openDetail('p2');
    await press(es.expenses.delete);
    await press(es.expenses.keepRefunds);
    await waitFor(() => expect(deletePurchase).toHaveBeenCalledWith({ purchaseId: 'p2', version: 4, scope: 'all', installmentNumber: 1, refunds: 'keep' }));
  });

  test('borrar una sola cuota no pregunta por los reintegros', async () => {
    jest.mocked(fetchRefundsOf).mockResolvedValue([refundRow()]);
    await openDetail();
    await choose('2/3');
    await press(es.expenses.delete);
    await choose(es.expenses.scopeThis);
    expect(screen.queryByText(es.expenses.deleteRefundsQuestion(1))).toBeNull();
    await press(es.expenses.confirmDelete);
    await waitFor(() => expect(deletePurchase).toHaveBeenCalledWith({ purchaseId: 'p1', version: 4, scope: 'this', installmentNumber: 2 }));
  });

  test('no deja confirmar el borrado hasta saber si la compra tiene reintegros', async () => {
    jest.mocked(fetchPurchase).mockResolvedValue([single()]);
    jest.mocked(fetchRefundsOf).mockReturnValue(new Promise(() => {}));
    await openDetail('p2');
    await press(es.expenses.delete);
    expect(await screen.findByRole('button', { name: es.expenses.confirmDelete })).toBeDisabled();
    expect(deletePurchase).not.toHaveBeenCalled();
  });

  test('un reintegro vinculado se edita sin categoría ni reparto', async () => {
    jest.mocked(fetchPurchase).mockResolvedValue([refundRow()]);
    await openDetail('p9');
    await press(es.expenses.edit);
    expect(await screen.findByLabelText(es.expenses.concept)).toBeTruthy();
    expect(screen.queryByRole('radio', { name: 'Casa' })).toBeNull();
    expect(screen.queryByRole('button', { name: new RegExp(`^${es.expenses.split}:`) })).toBeNull();
  });

  test('un reintegro sin vincular sí cambia categoría y reparto', async () => {
    jest.mocked(fetchPurchase).mockResolvedValue([refundRow({ refundOfId: null })]);
    await openDetail('p9');
    await press(es.expenses.edit);
    expect(await screen.findByRole('radio', { name: 'Casa' })).toBeTruthy();
    expect(screen.getByRole('button', { name: `${es.expenses.split}: ${es.expenses.splitUnchanged}` })).toBeTruthy();
  });

  test('editar un reintegro muestra el monto en positivo, sin cuotas, y manda el nuevo en positivo', async () => {
    jest.mocked(fetchPurchase).mockResolvedValue([refundRow({ amountMinor: -1000 })]);
    await openDetail('p9');
    await press(es.expenses.edit);
    expect((await screen.findByLabelText(es.expenses.amount)).props.value).toBe('10,00');
    expect(screen.getByRole('button', { name: es.expenses.saveRefund })).toBeTruthy();
    expect(screen.queryByRole('radio', { name: es.expenses.perInstallment })).toBeNull();
    fireEvent.changeText(screen.getByLabelText(es.expenses.amount), '12');
    await press(SAVE);
    await waitFor(() => expect(updatePurchase).toHaveBeenCalledWith({
      purchaseId: 'p9', version: 4, scope: 'all', installmentNumber: 1, changes: { amount: { kind: 'total', minor: 1200 } },
    }));
  });
});

describe('monedas', () => {
  test('la lista muestra cada gasto en la suya, con los decimales que tiene', async () => {
    jest.mocked(fetchExpenses).mockResolvedValue([
      single({ id: 'u', purchaseId: 'pu', concept: 'Hotel', amountMinor: 2000, currencyCode: 'USD' }),
      single({ id: 'c', purchaseId: 'pc', concept: 'Taxi', amountMinor: 2000, currencyCode: 'CLP' }),
    ]);
    await renderScreen(Gastos);
    expect(await screen.findByText('USD 20,00')).toBeTruthy();
    expect(screen.getByText('CLP 2.000')).toBeTruthy();
  });

  test('editar un gasto en una moneda sin decimales no admite "20,50"', async () => {
    jest.mocked(fetchPurchase).mockResolvedValue([single({ amountMinor: 2000, currencyCode: 'CLP' })]);
    await openDetail();
    await press(es.expenses.edit);
    const field = await screen.findByLabelText(es.expenses.amount);
    expect(field.props.value).toBe('2.000');
    expect(screen.getByText('CLP')).toBeTruthy();
    await fireEvent.changeText(field, '20,50');
    expect(await screen.findByText(es.expenses.amountInvalid)).toBeTruthy();
    expect(screen.getByRole('button', { name: SAVE })).toBeDisabled();
  });

  test('editar un gasto en USD manda el monto en centavos de dólar', async () => {
    jest.mocked(fetchPurchase).mockResolvedValue([single({ currencyCode: 'USD' })]);
    await openDetail();
    await press(es.expenses.edit);
    expect(await screen.findByText('USD')).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText(es.expenses.amount), '20,50');
    await press(SAVE);
    await waitFor(() => expect(updatePurchase).toHaveBeenCalledWith({
      purchaseId: 'p1', version: 4, scope: 'all', installmentNumber: 1, changes: { amount: { kind: 'total', minor: 2050 } },
    }));
  });
});

// Va al final: navegar a otra pantalla deja estado del router que pisa a las pruebas que siguen.
describe('corregir la moneda', () => {
  const DOLLAR = 'USD · Dólar estadounidense';
  const PESO = 'ARS · Peso argentino';
  const currencyButton = /^Moneda: /;
  const pickCurrency = async (option: string) => {
    await fireEvent.press(await screen.findByRole('button', { name: currencyButton }));
    await choose(option);
  };
  const amount = () => screen.getByLabelText(es.expenses.amount);
  const type = async (text: string) => fireEvent.changeText(await screen.findByLabelText(es.expenses.amount), text);
  const saveButton = () => screen.getByRole('button', { name: SAVE });
  const edit = async (rows: Expense[] = [single()], id = 'p1') => {
    jest.mocked(fetchPurchase).mockResolvedValue(rows);
    await openDetail(id);
    await press(es.expenses.edit);
    await screen.findByLabelText(es.expenses.amount);
  };
  const whole = [cuota(1), cuota(2), cuota(3)];
  const dollars = { currencyCode: 'USD', amount: { kind: 'total', minor: 2050 } };

  test('cambiarla vacía el monto y no deja guardar; volver la repone', async () => {
    await edit();
    await pickCurrency(DOLLAR);
    expect(amount().props.value).toBe('');
    expect(screen.queryByText(es.expenses.amountInvalid)).toBeNull();
    expect(saveButton()).toBeDisabled();
    await pickCurrency(PESO);
    expect(amount().props.value).toBe('10,00');
    expect(saveButton()).toBeDisabled();
  });

  test('en un gasto compartido pide confirmación y recién ahí manda', async () => {
    await edit();
    await pickCurrency(DOLLAR);
    await type('20,50');
    await press(SAVE);
    expect(await screen.findByText(es.currency.crossed('ARS', 'USD'))).toBeTruthy();
    expect(updatePurchase).not.toHaveBeenCalled();
    await press(es.currency.confirm);
    await waitFor(() => expect(updatePurchase).toHaveBeenCalledWith(expect.objectContaining({ changes: dollars })));
  });

  test('un gasto solo de quien pagó se guarda directo', async () => {
    await edit([single({ scope: 'personal', shares: [{ memberId: 'ana', amountMinor: 1000 }] })]);
    await pickCurrency(DOLLAR);
    await type('20,50');
    await press(SAVE);
    await waitFor(() => expect(updatePurchase).toHaveBeenCalledWith(expect.objectContaining({ changes: dollars })));
  });

  test('con el mismo número en otra moneda también manda el monto', async () => {
    await edit([single({ scope: 'personal', shares: [{ memberId: 'ana', amountMinor: 1000 }] })]);
    await pickCurrency(DOLLAR);
    await type('10,00');
    await press(SAVE);
    await waitFor(() => expect(updatePurchase).toHaveBeenCalledWith(expect.objectContaining({
      changes: { currencyCode: 'USD', amount: { kind: 'total', minor: 1000 } },
    })));
  });

  test('en cuotas pide confirmación aunque solo otra cuota sea compartida', async () => {
    await edit([cuota(1, { scope: 'personal', shares: [{ memberId: 'ana', amountMinor: 3333 }] }), cuota(2), cuota(3)]);
    await choose(es.expenses.scopeAll);
    await pickCurrency(DOLLAR);
    await type('20,50');
    await press(SAVE);
    expect(await screen.findByText(es.currency.crossed('ARS', 'USD'))).toBeTruthy();
    expect(updatePurchase).not.toHaveBeenCalled();
  });

  test('en cuotas editando solo una no se puede, y dice por qué', async () => {
    await edit(whole);
    expect(screen.getByText(es.errors.reasons.currency_whole_purchase)).toBeTruthy();
    expect(screen.queryByRole('button', { name: currencyButton })).toBeNull();
  });

  test('pasar de todas las cuotas a una deshace el cambio de moneda', async () => {
    await edit(whole);
    await choose(es.expenses.scopeAll);
    await pickCurrency(DOLLAR);
    await choose(es.expenses.scopeThis);
    expect(amount().props.value).toBe('33,33');
    expect(screen.getByText('ARS')).toBeTruthy();
    expect(saveButton()).toBeDisabled();
  });

  test('con reintegros no se puede, y dice por qué', async () => {
    jest.mocked(fetchRefundsOf).mockResolvedValue([refundRow()]);
    await edit();
    expect(await screen.findByText(es.errors.reasons.currency_has_refunds)).toBeTruthy();
    expect(screen.queryByRole('button', { name: currencyButton })).toBeNull();
  });

  test('un reintegro vinculado no la deja cambiar', async () => {
    await edit([refundRow()], 'p9');
    expect(screen.queryByRole('button', { name: currencyButton })).toBeNull();
  });

  test('si el servidor la rechaza, lo escrito sigue', async () => {
    jest.mocked(updatePurchase).mockRejectedValue(new ApiError('rule', { reason: 'currency_has_refunds' }));
    await edit([single({ scope: 'personal', shares: [{ memberId: 'ana', amountMinor: 1000 }] })]);
    await pickCurrency(DOLLAR);
    await type('20,50');
    await press(SAVE);
    expect(await screen.findByText(es.errors.reasons.currency_has_refunds)).toBeTruthy();
    expect(amount().props.value).toBe('20,50');
  });

  test('si alguien cambia la moneda mientras se edita, el número viejo no pasa a la nueva', async () => {
    jest.mocked(updatePurchase).mockRejectedValue(new ApiError('stale'));
    jest.mocked(fetchPurchase).mockResolvedValueOnce([single()]).mockResolvedValue([single({ currencyCode: 'USD', amountMinor: 200, version: 6 })]);
    await openDetail();
    await press(es.expenses.edit);
    await fireEvent.changeText(await screen.findByLabelText(es.expenses.concept), 'Lo mío');
    await press(SAVE);
    await waitFor(() => expect(amount().props.value).toBe('2,00'));
    expect(screen.getByLabelText(es.expenses.concept).props.value).toBe('Lo mío');
  });
});

describe('de la lista al detalle', () => {
  test('tocar un gasto abre su detalle', async () => {
    await renderScreen(Gastos, { 'gasto/[id]': Detalle });
    fireEvent.press(await screen.findByText(/^Heladera/));
    expect(await screen.findByText(es.expenses.edit)).toBeTruthy();
    expect(fetchPurchase).toHaveBeenCalledWith('p1');
  });
});
