import { fireEvent, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import { palettes } from '@/ui/theme';
import Categorias from '../../../app/configuracion/categorias';
import Configuracion from '../../../app/configuracion';
import Periodo from '../../../app/configuracion/periodo';
import Tope from '../../../app/configuracion/tope';
import { useSession } from '@/features/auth/SessionProvider';
import { fetchHouseholdInfo } from '@/features/expenses/api';
import { fetchCategories, saveCategory } from '@/features/household/categories';
import { fetchBudget, saveBudget } from '@/features/home/api';
import { fetchPeriodSettings, setPeriodRule } from '@/features/household/period';
import { fetchMembers } from '@/features/members/api';
import { es } from '@/i18n/es';
import { ApiError, callApi } from '@/lib/api';
import { readInScreenHelp } from '@/test/info';
import { renderScreen } from '@/test/renderScreen';

jest.mock('@/lib/supabase', () => ({ supabase: {} }));
jest.mock('@/features/auth/api', () => ({ signOut: jest.fn() }));
jest.mock('@/features/outbox/OutboxProvider', () => ({ ...jest.requireActual('@/features/outbox/OutboxProvider'), useOutbox: () => ({ waiting: 0, rejected: 0, wipe: async () => {} }) }));
jest.mock('@/features/auth/SessionProvider', () => ({ useSession: jest.fn() }));
jest.mock('@/lib/api', () => ({ ...jest.requireActual('@/lib/api'), callApi: jest.fn() }));
jest.mock('@/features/expenses/api', () => ({ ...jest.requireActual('@/features/expenses/api'), fetchHouseholdInfo: jest.fn() }));
jest.mock('@/features/members/api', () => ({ ...jest.requireActual('@/features/members/api'), fetchMembers: jest.fn() }));
jest.mock('@/features/household/period', () => ({ ...jest.requireActual('@/features/household/period'), fetchPeriodSettings: jest.fn(), setPeriodRule: jest.fn() }));
jest.mock('@/features/home/api', () => ({ ...jest.requireActual('@/features/home/api'), fetchBudget: jest.fn(), saveBudget: jest.fn() }));
jest.mock('@/features/household/categories', () => ({ ...jest.requireActual('@/features/household/categories'), fetchCategories: jest.fn(), saveCategory: jest.fn() }));

const press = async (name: string) => fireEvent.press(await screen.findByRole('button', { name }));
const asRole = (role: 'admin' | 'member') => jest.mocked(fetchMembers).mockResolvedValue({
  name: 'Casa', basis: 'equal', splitVersion: 1,
  members: [{ id: 'ana', name: 'Ana', kind: 'person', userId: 'u1', role, guardianId: null, weight: 1 }],
});

beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  jest.mocked(useSession).mockReturnValue({ status: 'signed-in', userId: 'u1', retry: async () => {} });
  asRole('admin');
  jest.mocked(fetchPeriodSettings).mockResolvedValue({ rule: { kind: 'day_of_month', day: 25 }, today: '2026-12-02', currentEndsOn: '2026-12-24' });
  jest.mocked(fetchCategories).mockResolvedValue([{ id: 'c1', name: 'Comida' }]);
  jest.mocked(setPeriodRule).mockResolvedValue();
  jest.mocked(saveCategory).mockResolvedValue('nueva');
  jest.mocked(fetchHouseholdInfo).mockResolvedValue({
    currencyCode: 'ARS', exponent: 2, today: '2026-12-02', period: { startsOn: '2026-11-25', endsOn: '2026-12-24' },
  });
  jest.mocked(callApi).mockResolvedValue(null);
  jest.mocked(fetchBudget).mockResolvedValue(null);
  jest.mocked(saveBudget).mockResolvedValue();
});

const currencyRow = `${es.settings.currency}: ARS`;
const pickDollar = async () => {
  await press(currencyRow);
  await fireEvent.press(await screen.findByRole('radio', { name: 'USD · Dólar estadounidense' }));
};

test('quien administra cambia la moneda predeterminada', async () => {
  await renderScreen(Configuracion);
  await pickDollar();
  expect(callApi).toHaveBeenCalledWith('updateHousehold', { currencyCode: 'USD' });
});

test('si no se puede cambiar la moneda, se ve por qué', async () => {
  jest.mocked(callApi).mockRejectedValue(new ApiError('no_permission'));
  await renderScreen(Configuracion);
  await pickDollar();
  expect(await screen.findByText(es.errors.no_permission)).toBeTruthy();
});

test('la configuración se ve en dos grupos', async () => {
  await renderScreen(Configuracion);
  expect(await screen.findByRole('header', { name: es.settings.account })).toBeTruthy();
  expect(screen.getByRole('header', { name: es.settings.household })).toBeTruthy();
  expect(await screen.findByRole('button', { name: es.split.title })).toBeTruthy();
  expect(screen.getByRole('button', { name: es.leave.title })).toBeTruthy();
});

test('un miembro común no ve lo que es de quien administra', async () => {
  asRole('member');
  await renderScreen(Configuracion);
  expect(await screen.findByRole('button', { name: es.members.title })).toBeTruthy();
  expect(screen.queryByRole('button', { name: es.split.title })).toBeNull();
  expect(screen.queryByRole('button', { name: es.invitations.title })).toBeNull();
  expect(screen.queryByRole('button', { name: es.settings.period })).toBeNull();
  expect(screen.queryByRole('button', { name: es.budget.title })).toBeNull();
  expect(screen.queryByRole('button', { name: new RegExp(`^${es.settings.currency}`) })).toBeNull();
});

test('Período: que el actual no cambia está en la ayuda', async () => {
  await renderScreen(Periodo);
  await readInScreenHelp(es.settings.periodHelp);
});

test('antes de guardar muestra el empalme', async () => {
  await renderScreen(Periodo);
  await fireEvent.press(await screen.findByRole('radio', { name: '10' }));
  expect(screen.getByText(es.settings.transition('25 dic 2026', '9 ene 2027'))).toBeTruthy();
  await press(es.settings.save);
  expect(jest.mocked(setPeriodRule).mock.calls[0]?.[0]).toEqual({ kind: 'day_of_month', day: 10 });
});

test('sin cambios no hay nada que guardar', async () => {
  await renderScreen(Periodo);
  expect(await screen.findByRole('button', { name: es.settings.save })).toBeDisabled();
});

test('agrega una categoría', async () => {
  await renderScreen(Categorias);
  await fireEvent.changeText(await screen.findByLabelText(es.categories.newName), 'Viajes');
  await press(es.categories.add);
  expect(jest.mocked(saveCategory).mock.calls[0]?.[0]).toEqual({ id: null, name: 'Viajes' });
});

test('un nombre repetido se explica y queda escrito', async () => {
  jest.mocked(saveCategory).mockRejectedValue(new ApiError('already_exists'));
  await renderScreen(Categorias);
  await fireEvent.changeText(await screen.findByLabelText(es.categories.newName), 'comida');
  await press(es.categories.add);
  expect(await screen.findByText(es.categories.repeated)).toBeTruthy();
  expect(screen.getByLabelText(es.categories.newName).props.value).toBe('comida');
});

test('otro error de api se muestra con su texto', async () => {
  jest.mocked(saveCategory).mockRejectedValue(new ApiError('no_permission'));
  await renderScreen(Categorias);
  await fireEvent.changeText(await screen.findByLabelText(es.categories.newName), 'Viajes');
  await press(es.categories.add);
  expect(await screen.findByText(es.errors.no_permission)).toBeTruthy();
});

test('cambia el nombre de una y la archiva', async () => {
  await renderScreen(Categorias);
  await press('Comida');
  await fireEvent.changeText(screen.getByLabelText(es.categories.name), 'Súper');
  await press(es.settings.save);
  expect(jest.mocked(saveCategory).mock.calls[0]?.[0]).toEqual({ id: 'c1', name: 'Súper' });
  await press('Comida');
  await press(es.categories.archive);
  expect(jest.mocked(saveCategory).mock.calls[1]?.[0]).toEqual({ id: 'c1', archive: true });
});

test('el ícono se elige al crear una categoría y al editarla', async () => {
  await renderScreen(Categorias);
  await fireEvent.changeText(await screen.findByLabelText(es.categories.newName), 'Mascotas');
  await fireEvent.press(screen.getByRole('radio', { name: 'Mascotas' }));
  await press(es.categories.add);
  expect(jest.mocked(saveCategory).mock.calls[0]?.[0]).toEqual({ id: null, name: 'Mascotas', icon: 'mascotas' });
  await press('Comida');
  // Muestra el que ya se ve, aunque no esté guardado. El otro selector es el de la categoría nueva.
  expect(screen.getAllByRole('radio', { name: 'Frutas' })[0]).toBeChecked();
  await fireEvent.press(screen.getAllByRole('radio', { name: 'Supermercado' })[0]!);
  await press(es.settings.save);
  expect(jest.mocked(saveCategory).mock.calls[1]?.[0]).toEqual({ id: 'c1', name: 'Comida', icon: 'supermercado' });
});

test('un miembro común ve las categorías y no las cambia', async () => {
  asRole('member');
  await renderScreen(Categorias);
  expect(await screen.findByText('Comida')).toBeTruthy();
  expect(screen.queryByLabelText(es.categories.newName)).toBeNull();
});

describe('el tope', () => {
  const field = () => screen.getByLabelText(es.budget.amount);
  const type = async (text: string) => fireEvent.changeText(await screen.findByLabelText(es.budget.amount), text);
  const pickCurrency = async (option: string) => {
    await press(screen.getByRole('button', { name: /^Moneda: / }).props.accessibilityLabel as string);
    await fireEvent.press(await screen.findByRole('radio', { name: option }));
  };
  const set = () => jest.mocked(fetchBudget).mockResolvedValue({ amountMinor: 180000000, currencyCode: 'ARS', thresholds: [50, 100] });

  test('qué cuenta para el tope está en la ayuda', async () => {
    await renderScreen(Tope);
    await readInScreenHelp(es.budget.help);
  });

  test('quien administra tiene la fila en Configuración', async () => {
    await renderScreen(Configuracion, { 'configuracion/tope': Tope });
    await press(es.budget.title);
    expect(await screen.findByLabelText(es.budget.amount)).toBeTruthy();
  });

  test('sin tope: en la moneda del hogar, y guarda con los umbrales de siempre', async () => {
    await renderScreen(Tope);
    expect(await screen.findByRole('button', { name: 'Moneda: ARS' })).toBeTruthy();
    expect(screen.getByRole('button', { name: es.settings.save })).toBeDisabled();
    await type('1.800.000');
    await press(es.settings.save);
    expect(jest.mocked(saveBudget).mock.calls[0]?.[0]).toEqual({ amountMinor: 180000000, currencyCode: 'ARS', thresholds: [75, 90, 100] });
  });

  test('los porcentajes de aviso se ven, se cambian y uno mal escrito no deja guardar', async () => {
    set();
    await renderScreen(Tope);
    const field = await screen.findByLabelText(es.budget.thresholds);
    expect(field.props.value).toBe('50, 100');

    await fireEvent.changeText(field, '50, 500');
    expect(screen.getByText(es.budget.thresholdsInvalid)).toBeTruthy();
    expect(screen.getByRole('button', { name: es.settings.save })).toBeDisabled();

    await fireEvent.changeText(field, '100, 60');
    await fireEvent.press(screen.getByRole('button', { name: es.settings.save }));
    expect(jest.mocked(saveBudget).mock.calls[0]?.[0]).toEqual({ amountMinor: 180000000, currencyCode: 'ARS', thresholds: [60, 100] });
  });

  test('con tope: lo muestra y conserva sus umbrales', async () => {
    set();
    await renderScreen(Tope);
    expect(await screen.findByDisplayValue('1.800.000,00')).toBeTruthy();
    expect(screen.getByRole('button', { name: es.settings.save })).toBeDisabled();
    await type('2.000.000');
    await press(es.settings.save);
    expect(jest.mocked(saveBudget).mock.calls[0]?.[0]).toEqual({ amountMinor: 200000000, currencyCode: 'ARS', thresholds: [50, 100] });
  });

  test('cambiar la moneda vacía el monto y volver lo repone', async () => {
    set();
    await renderScreen(Tope);
    await screen.findByDisplayValue('1.800.000,00');
    await pickCurrency('USD · Dólar estadounidense');
    expect(field().props.value).toBe('');
    expect(screen.getByRole('button', { name: es.settings.save })).toBeDisabled();
    await pickCurrency('ARS · Peso argentino');
    expect(field().props.value).toBe('1.800.000,00');
  });

  test('si no se puede guardar, se ve por qué y lo escrito sigue', async () => {
    jest.mocked(saveBudget).mockRejectedValue(new ApiError('no_permission'));
    await renderScreen(Tope);
    await type('500');
    await press(es.settings.save);
    expect(await screen.findByText(es.errors.no_permission)).toBeTruthy();
    expect(field().props.value).toBe('500');
  });

  test('quien no administra no puede ponerlo ni entrando directo', async () => {
    asRole('member');
    await renderScreen(Tope);
    expect(await screen.findByText(es.members.unavailable)).toBeTruthy();
  });
});

describe('Configuración', () => {
  it('cada entrada tiene su ícono con el tinte de su grupo, no el gris de antes', async () => {
    await renderScreen(() => <Configuracion />);
    await screen.findByText(es.categories.title);
    const fondos = screen.getAllByTestId('circulo').map((c) => (StyleSheet.flatten(c.props.style) as { backgroundColor: string }).backgroundColor);
    expect(new Set(fondos).size).toBeGreaterThan(3);
    expect(fondos).not.toContain(palettes.light.soft);
  });
});
