import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import Detalle from '../../../app/fijo/[id]';
import Carga from '../../../app/carga/index';
import type { Member } from '@/domain/permissions';
import { useSession } from '@/features/auth/SessionProvider';
import { fetchHouseholdInfo } from '@/features/expenses/api';
import { fetchCategories } from '@/features/household/categories';
import { fetchMembers } from '@/features/members/api';
import { fetchMethods, type Method } from '@/features/payment-methods/api';
import { deleteRecurring, fetchRecurring, saveRecurring, type Recurring } from '@/features/recurring/api';
import { es } from '@/i18n/es';
import { formatDate } from '@/i18n/format';
import { ApiError } from '@/lib/api';
import { openRow, pick } from '@/test/form';
import { readBehindInfo } from '@/test/info';
import { renderScreen } from '@/test/renderScreen';

jest.mock('@/lib/supabase', () => ({ supabase: {} }));
jest.mock('@/features/auth/SessionProvider', () => ({ useSession: jest.fn() }));
jest.mock('@/features/members/api', () => ({ ...jest.requireActual('@/features/members/api'), fetchMembers: jest.fn() }));
jest.mock('@/features/household/categories', () => ({ ...jest.requireActual('@/features/household/categories'), fetchCategories: jest.fn() }));
jest.mock('@/features/payment-methods/api', () => ({ ...jest.requireActual('@/features/payment-methods/api'), fetchMethods: jest.fn() }));
jest.mock('@/features/expenses/api', () => ({ ...jest.requireActual('@/features/expenses/api'), fetchHouseholdInfo: jest.fn() }));
jest.mock('@/features/recurring/api', () => ({ ...jest.requireActual('@/features/recurring/api'), fetchRecurring: jest.fn(), saveRecurring: jest.fn(), deleteRecurring: jest.fn() }));

const ana: Member = { id: 'ana', name: 'Ana', kind: 'person', userId: 'u1', role: 'admin', guardianId: null, weight: 1 };
const beto: Member = { ...ana, id: 'beto', name: 'Beto', userId: 'u2', role: 'member' };
const caro: Member = { ...ana, id: 'caro', name: 'Caro', userId: 'u3', role: 'member' };
const cash: Method = {
  id: 'cash', name: 'Efectivo', payerId: null, splitMode: 'household_rule', assignedId: null, installments: false,
  closing: null, due: null, hasStatements: false, cards: [], version: 1,
};
const visa: Method = { ...cash, id: 'visa', name: 'Visa', payerId: 'ana' };
const alquiler: Recurring = {
  id: 'r1', concept: 'Alquiler', categoryId: 'casa', categoryName: 'Casa', methodId: 'cash', methodName: 'Efectivo', cardId: null, paidById: 'ana',
  createdById: 'ana', estimatedMinor: 100000, currencyCode: 'ARS', dateRule: { kind: 'day_of_month', day: 10 }, autoConfirm: false, splitBasis: null,
  scope: 'common', visibility: 'open', startsOn: '2026-11-01', endsOn: null, version: 3, shares: [],
};

const type = async (label: string, text: string) => fireEvent.changeText(await screen.findByLabelText(label), text);
const choose = async (name: string | RegExp) => fireEvent.press(await screen.findByRole('radio', { name }));
const press = async (name: string) => fireEvent.press(await screen.findByRole('button', { name }));
const openNew = () => renderScreen(Carga, {}, '/pantalla?tipo=fijo');
const sent = () => jest.mocked(saveRecurring).mock.calls[0]?.[0];
const asMe = (user: 'u1' | 'u2' | 'u3') => jest.mocked(useSession).mockReturnValue({ status: 'signed-in', userId: user, retry: async () => {} });

beforeEach(() => {
  jest.clearAllMocks();
  asMe('u1');
  jest.mocked(fetchMembers).mockResolvedValue({ name: 'Casa', basis: 'equal', splitVersion: 1, members: [ana, beto, caro] });
  jest.mocked(fetchCategories).mockResolvedValue([{ id: 'comida', name: 'Comida' }, { id: 'casa', name: 'Casa' }]);
  jest.mocked(fetchMethods).mockResolvedValue([cash, visa]);
  jest.mocked(fetchHouseholdInfo).mockResolvedValue({
    currencyCode: 'ARS', exponent: 2, today: '2026-12-03', period: { startsOn: '2026-11-25', endsOn: '2026-12-24' },
  });
  jest.mocked(fetchRecurring).mockResolvedValue([alquiler]);
  jest.mocked(saveRecurring).mockResolvedValue({ recurringId: 'r1', version: 4 });
});

describe('crear un fijo', () => {
  test('nombre, monto estimado y guardar: manda la intención, sin versión y común', async () => {
    await openNew();
    await type(es.recurring.name, 'Alquiler');
    await type(es.recurring.estimated, '1.000,00');
    await press(es.recurring.save);
    await waitFor(() => expect(saveRecurring).toHaveBeenCalledTimes(1));
    expect(sent()).toMatchObject({
      concept: 'Alquiler', estimated: 100000, categoryId: 'comida', methodId: 'cash', autoConfirm: false, split: { scope: 'common' },
      dateRule: { kind: 'day_of_month', day: 1 }, startsOn: '2026-12-03',
    });
    expect(sent()).not.toHaveProperty('version');
    expect(sent()!.id).toEqual(expect.any(String));
  });

  test('qué pasa si no se confirma solo está detrás de la i; que empieza hoy, a la vista', async () => {
    await openNew();
    await readBehindInfo(es.info.auto, es.recurring.autoHelp);
    expect(screen.getByText(es.recurring.startsToday)).toBeTruthy();
  });

  test('sin nombre o sin monto no deja guardar', async () => {
    await openNew();
    await screen.findByLabelText(es.recurring.name);
    expect(screen.getByRole('button', { name: es.recurring.save })).toBeDisabled();
    await type(es.recurring.name, 'Alquiler');
    await type(es.recurring.estimated, '0');
    expect(screen.getByRole('button', { name: es.recurring.save })).toBeDisabled();
    await type(es.recurring.estimated, '5');
    expect(screen.getByRole('button', { name: es.recurring.save })).toBeEnabled();
  });

  test('confirmar solo al llegar su día es opcional y se manda', async () => {
    await openNew();
    await type(es.recurring.name, 'Internet');
    await type(es.recurring.estimated, '250');
    await choose(es.settings.on);
    await press(es.recurring.save);
    await waitFor(() => expect(saveRecurring).toHaveBeenCalled());
    expect(sent()).toMatchObject({ autoConfirm: true });
  });

  test('algunas personas con su propio reparto', async () => {
    await openNew();
    await type(es.recurring.name, 'Gym');
    await type(es.recurring.estimated, '40');
    await pick(es.expenses.split, es.expenses.partial);
    await press(es.recurring.save);
    await waitFor(() => expect(saveRecurring).toHaveBeenCalled());
    expect(sent()!.split).toMatchObject({ scope: 'partial', basis: 'equal' });
  });

  test('un error del servidor se muestra y deja reintentar', async () => {
    jest.mocked(saveRecurring).mockRejectedValueOnce(new ApiError('unexpected'));
    await openNew();
    await type(es.recurring.name, 'Alquiler');
    await type(es.recurring.estimated, '10');
    await press(es.recurring.save);
    expect(await screen.findByText(es.errors.unexpected)).toBeTruthy();
    expect(screen.getByRole('button', { name: es.recurring.save })).toBeEnabled();
  });
});

describe('la fecha de un fijo', () => {
  test('la fila dice la regla y en su hoja se cambia', async () => {
    await openNew();
    await type(es.recurring.name, 'Alquiler');
    await type(es.recurring.estimated, '10');
    expect(screen.getByRole('button', { name: `${es.expenses.date}: ${es.recurring.dayOfMonth(1)}` })).toBeTruthy();
    await pick(es.expenses.date, es.dateRule.weekOfMonth);
    await press(es.expenses.done);
    await press(es.recurring.save);
    await waitFor(() => expect(saveRecurring).toHaveBeenCalled());
    expect(sent()!.dateRule).toEqual({ kind: 'week_of_month', week: '1', weekday: 1 });
  });
});

describe('la moneda del fijo', () => {
  const pickCurrency = async (option: string) => {
    await fireEvent.press(await screen.findByRole('button', { name: /^Moneda: / }));
    await choose(option);
  };
  const DOLLAR = 'USD · Dólar estadounidense';

  test('uno nuevo manda la que se ve, y se puede elegir otra', async () => {
    await openNew();
    await type(es.recurring.name, 'Alquiler');
    await type(es.recurring.estimated, '10');
    await pickCurrency(DOLLAR);
    expect(screen.getByLabelText(es.recurring.estimated).props.value).toBe('10');
    await press(es.recurring.save);
    await waitFor(() => expect(saveRecurring).toHaveBeenCalled());
    expect(sent()).toMatchObject({ currencyCode: 'USD', estimated: 1000 });
  });

  test('al editar, cambiarla vacía el estimado y volver lo repone', async () => {
    await renderScreen(Carga, { 'fijo/[id]': Detalle }, '/fijo/r1');
    await press(es.recurring.edit);
    expect(await screen.findByDisplayValue('1.000,00')).toBeTruthy();
    await pickCurrency(DOLLAR);
    expect(screen.getByLabelText(es.recurring.estimated).props.value).toBe('');
    expect(screen.getByRole('button', { name: es.recurring.save })).toBeDisabled();
    await pickCurrency('ARS · Peso argentino');
    expect(screen.getByDisplayValue('1.000,00')).toBeTruthy();
    await press(es.recurring.save);
    await waitFor(() => expect(saveRecurring).toHaveBeenCalled());
    expect(sent()).toMatchObject({ currencyCode: 'ARS', estimated: 100000 });
  });
});

describe('el detalle: editar y borrar', () => {
  const open = () => renderScreen(Carga, { 'fijo/[id]': Detalle }, '/fijo/r1');

  test('muestra el fijo con su regla y su estimación', async () => {
    await open();
    expect(await screen.findByText('Alquiler')).toBeTruthy();
    expect(screen.getByText(/Día 10 de cada mes/)).toBeTruthy();
    expect(screen.getByText(/ARS 1.000,00/)).toBeTruthy();
  });

  test('un fijo con porcentajes muestra cómo se reparte', async () => {
    jest.mocked(fetchRecurring).mockResolvedValue([{
      ...alquiler, scope: 'partial', splitBasis: 'percentage',
      shares: [{ memberId: 'ana', weight: 50 }, { memberId: 'beto', weight: 25 }, { memberId: 'caro', weight: 25 }],
    }]);
    await open();
    expect(await screen.findByText(es.recurring.ownSplit)).toBeTruthy();
    expect(screen.getByText('50 %')).toBeTruthy();
    expect(screen.getAllByText('25 %')).toHaveLength(2);
    expect(screen.getByText(beto.name)).toBeTruthy();
  });

  test('un fijo en otra moneda se muestra y se edita en la suya', async () => {
    jest.mocked(fetchRecurring).mockResolvedValue([{ ...alquiler, currencyCode: 'USD' }]);
    await open();
    expect(await screen.findByText(/USD 1.000,00/)).toBeTruthy();
    await press(es.recurring.edit);
    expect(await screen.findByText('USD')).toBeTruthy();
  });

  test('editar precarga, y guarda con la versión abierta y el reparto de siempre', async () => {
    await open();
    await press(es.recurring.edit);
    expect(await screen.findByDisplayValue('Alquiler')).toBeTruthy();
    expect(screen.getByDisplayValue('1.000,00')).toBeTruthy();
    await type(es.recurring.estimated, '1.200,00');
    await press(es.recurring.save);
    await waitFor(() => expect(saveRecurring).toHaveBeenCalledTimes(1));
    expect(sent()).toMatchObject({ id: 'r1', version: 3, concept: 'Alquiler', estimated: 120000, split: { scope: 'common' }, startsOn: '2026-11-01' });
  });

  test('al editar sin tocar el reparto, la fila dice "Sin cambios" y se manda el que tenía', async () => {
    jest.mocked(fetchRecurring).mockResolvedValue([{
      ...alquiler, scope: 'partial', splitBasis: 'percentage',
      shares: [{ memberId: 'ana', weight: 50 }, { memberId: 'beto', weight: 25 }, { memberId: 'caro', weight: 25 }],
    }]);
    await open();
    await press(es.recurring.edit);
    await openRow(es.expenses.split);
    await press(es.nav.close);
    expect(screen.getByRole('button', { name: `${es.expenses.split}: ${es.expenses.splitUnchanged}` })).toBeTruthy();
    await press(es.recurring.save);
    await waitFor(() => expect(saveRecurring).toHaveBeenCalled());
    expect(sent()!.split).toMatchObject({ scope: 'partial', basis: 'percentage' });
  });

  test('cambiar de medio al editar no cambia quién lo paga', async () => {
    jest.mocked(fetchRecurring).mockResolvedValue([{ ...alquiler, paidById: 'beto' }]);
    await open();
    await press(es.recurring.edit);
    await pick(es.expenses.paidWith, 'Visa');
    await pick(es.expenses.paidWith, 'Efectivo');
    await press(es.recurring.save);
    await waitFor(() => expect(saveRecurring).toHaveBeenCalled());
    expect(sent()).toMatchObject({ methodId: 'cash', paidById: 'beto' });
  });

  test('con el reparto sin tocar, la hoja no marca ninguna opción', async () => {
    await open();
    await press(es.recurring.edit);
    await openRow(es.expenses.split);
    expect(screen.getByRole('radio', { name: es.expenses.common })).not.toBeChecked();
  });

  test('al editar, el reparto elegido reemplaza al que tenía', async () => {
    await open();
    await press(es.recurring.edit);
    await pick(es.expenses.split, es.expenses.partial);
    await press(es.expenses.done);
    await press(es.recurring.save);
    await waitFor(() => expect(saveRecurring).toHaveBeenCalled());
    expect(sent()!.split).toMatchObject({ scope: 'partial', basis: 'equal' });
  });

  test('si alguien lo cambió mientras se editaba, avisa y no pierde lo escrito', async () => {
    jest.mocked(saveRecurring).mockRejectedValueOnce(new ApiError('stale'));
    await open();
    await press(es.recurring.edit);
    await type(es.recurring.estimated, '1.200,00');
    await press(es.recurring.save);
    expect(await screen.findByText(es.expenses.changedWhileEditing)).toBeTruthy();
    expect(screen.getByDisplayValue('1.200,00')).toBeTruthy();
  });

  test('borrar pregunta primero y manda el id con la versión abierta, sin mostrar "no existe" al salir', async () => {
    jest.mocked(deleteRecurring).mockImplementation(async () => {
      jest.mocked(fetchRecurring).mockResolvedValue([]);
      return null;
    });
    await open();
    await press(es.recurring.remove);
    expect(await screen.findByText(es.recurring.removeAsk)).toBeTruthy();
    expect(deleteRecurring).not.toHaveBeenCalled();
    await press(es.recurring.removeYes);
    await waitFor(() => expect(deleteRecurring).toHaveBeenCalledTimes(1));
    expect(jest.mocked(deleteRecurring).mock.calls[0]![0]).toEqual({ id: 'r1', version: 3 });
    expect(screen.queryByText(es.recurring.gone)).toBeNull();
  });

  test('cancelar no borra nada', async () => {
    await open();
    await press(es.recurring.remove);
    await press(es.expenses.cancel);
    expect(await screen.findByRole('button', { name: es.recurring.remove })).toBeTruthy();
    expect(deleteRecurring).not.toHaveBeenCalled();
  });

  test('un fijo terminado dice cuándo y también se puede borrar', async () => {
    jest.mocked(fetchRecurring).mockResolvedValue([{ ...alquiler, endsOn: '2026-12-01' }]);
    await open();
    expect(await screen.findByText(es.recurring.endedOn(formatDate('2026-12-01')))).toBeTruthy();
    expect(screen.getByRole('button', { name: es.recurring.remove })).toBeTruthy();
  });

  test('un miembro común no edita ni borra el fijo de otro', async () => {
    asMe('u3');
    await open();
    await screen.findByText('Alquiler');
    expect(screen.queryByRole('button', { name: es.recurring.edit })).toBeNull();
    expect(screen.queryByRole('button', { name: es.recurring.remove })).toBeNull();
  });

  test('un fijo que no se ve dice que no existe', async () => {
    jest.mocked(fetchRecurring).mockResolvedValue([]);
    await open();
    expect(await screen.findByText(es.recurring.gone)).toBeTruthy();
    expect(screen.getAllByRole('button', { name: es.nav.back })).toHaveLength(2);
  });
});

test('un fijo cuya categoría se archivó lo dice y no guarda hasta elegir otra', async () => {
  jest.mocked(fetchRecurring).mockResolvedValue([{ ...alquiler, categoryId: 'vieja', categoryName: 'Vieja' }]);
  await renderScreen(Carga, { 'fijo/[id]': Detalle }, '/fijo/r1');
  await press(es.recurring.edit);
  expect(await screen.findByText(es.recurring.archivedCategory('Vieja'))).toBeTruthy();
  expect(screen.getByRole('button', { name: es.recurring.save })).toBeDisabled();
  await choose(/Comida/);
  expect(screen.queryByText(es.recurring.archivedCategory('Vieja'))).toBeNull();
  await press(es.recurring.save);
  await waitFor(() => expect(sent()).toMatchObject({ categoryId: 'comida' }));
});
