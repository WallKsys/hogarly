import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import Detalle from '../../../app/configuracion/medio/[id]/index';
import Datos from '../../../app/configuracion/medio/[id]/datos';
import Tarjeta from '../../../app/configuracion/medio/[id]/tarjeta/[cardId]';
import Nuevo from '../../../app/configuracion/medio/nuevo';
import Medios from '../../../app/configuracion/medios';
import type { Member } from '@/domain/permissions';
import { useSession } from '@/features/auth/SessionProvider';
import { fetchPeriodSettings } from '@/features/household/period';
import { fetchMembers } from '@/features/members/api';
import { archiveCard, archiveMethod, fetchMethods, saveCard, saveMethod, type Method } from '@/features/payment-methods/api';
import { MethodForm } from '@/features/payment-methods/MethodForm';
import { es } from '@/i18n/es';
import { ApiError } from '@/lib/api';
import { openRow, pickOn } from '@/test/form';
import { toDate } from '@/ui/calendarDate';
import { readBehindInfo } from '@/test/info';
import { renderScreen } from '@/test/renderScreen';

jest.mock('@/lib/supabase', () => ({ supabase: {} }));
jest.mock('@/features/auth/SessionProvider', () => ({ useSession: jest.fn() }));
jest.mock('@/features/members/api', () => ({ ...jest.requireActual('@/features/members/api'), fetchMembers: jest.fn() }));
jest.mock('@/features/household/period', () => ({ ...jest.requireActual('@/features/household/period'), fetchPeriodSettings: jest.fn() }));
jest.mock('@/features/payment-methods/api', () => ({
  ...jest.requireActual('@/features/payment-methods/api'),
  fetchMethods: jest.fn(), saveMethod: jest.fn(), saveCard: jest.fn(), archiveMethod: jest.fn(), archiveCard: jest.fn(),
}));

jest.mock('@/features/payment-methods/statements', () => ({
  ...jest.requireActual('@/features/payment-methods/statements'),
  fetchStatements: jest.fn(async () => []),
}));

const ana: Member = { id: 'ana', name: 'Ana', kind: 'person', userId: 'u1', role: 'admin', guardianId: null, weight: 1 };
const beto: Member = { ...ana, id: 'beto', name: 'Beto', userId: 'u2', role: 'member' };
const pozo: Member = { ...beto, id: 'pozo', name: 'Pozo', kind: 'fund', userId: null, guardianId: 'ana', weight: 0 };
const visa: Method = {
  id: 'visa', name: 'Visa', payerId: 'ana', splitMode: 'household_rule', assignedId: null, installments: true,
  closing: { kind: 'day_of_month', day: 20 }, due: { kind: 'day_of_month', day: 5 }, hasStatements: true, cards: [], version: 1,
};
const press = async (name: string) => fireEvent.press(await screen.findByRole('button', { name }));
const choose = async (name: string, index = 0) => {
  const options = await screen.findAllByRole('radio', { name });
  await fireEvent.press(options[index]!);
};
const BASE = 'configuracion/medio';
const openAt = (path: string) => renderScreen(Medios, {
  [`${BASE}/nuevo`]: Nuevo, [`${BASE}/[id]/index`]: Detalle, [`${BASE}/[id]/datos`]: Datos, [`${BASE}/[id]/tarjeta/[cardId]`]: Tarjeta,
}, `/${BASE}/${path}`);
const asRole = (role: 'admin' | 'member') =>
  jest.mocked(fetchMembers).mockResolvedValue({ name: 'Casa', basis: 'equal', splitVersion: 1, members: [{ ...ana, role }, beto, pozo] });

beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  jest.mocked(useSession).mockReturnValue({ status: 'signed-in', userId: 'u1', retry: async () => {} });
  asRole('admin');
  jest.mocked(fetchPeriodSettings).mockResolvedValue({ rule: { kind: 'day_of_month', day: 25 }, today: '2026-12-02', currentEndsOn: '2026-12-24' });
  jest.mocked(fetchMethods).mockResolvedValue([visa]);
  jest.mocked(saveMethod).mockResolvedValue({ methodId: 'nuevo', version: 1 });
  jest.mocked(saveCard).mockResolvedValue({ cardId: 'c1', version: 1 });
  jest.mocked(archiveMethod).mockResolvedValue();
  jest.mocked(archiveCard).mockResolvedValue();
});

test('la lista muestra quién paga', async () => {
  await renderScreen(Medios);
  expect(await screen.findByText(es.methods.paidBy('Ana'))).toBeTruthy();
});

const saved = () => jest.mocked(saveMethod).mock.calls[0]?.[0];
const typeName = async (name: string) => fireEvent.changeText(await screen.findByLabelText(es.methods.name), name);
const saveButton = () => screen.getByRole('button', { name: es.settings.save });

test('primero pregunta qué es, y sin eso no pide nada más', async () => {
  await openAt('nuevo');
  expect(await screen.findByRole('radio', { name: es.methods.kinds.credit })).toBeTruthy();
  expect(screen.queryByLabelText(es.methods.name)).toBeNull();
});

test('efectivo: solo nombre y reparto', async () => {
  await openAt('nuevo');
  await choose(es.methods.kinds.cash);
  await typeName('Caja');
  expect(screen.queryByText(es.methods.payer)).toBeNull();
  expect(screen.queryByText(es.methods.installments)).toBeNull();
  await choose(es.methods.askAlways);
  await press(es.settings.save);
  expect(saved()).toEqual({
    id: null, version: null, name: 'Caja', payerId: null, splitMode: 'ask_always', assignedId: null, installments: false,
    closing: null, due: null, firstClosesOn: null, firstCycleOffset: null,
  });
});

test('débito: hay que decir de quién es, y no pide fechas', async () => {
  await openAt('nuevo');
  await choose(es.methods.kinds.debit);
  await typeName('Débito');
  expect(saveButton()).toBeDisabled();
  expect(screen.queryByText(es.methods.closes)).toBeNull();
  await choose('Beto');
  await press(es.settings.save);
  expect(saved()).toMatchObject({ payerId: 'beto', closing: null, due: null });
});

test('tarjeta de crédito: pagador, cierre y vencimiento son obligatorios', async () => {
  await openAt('nuevo');
  await choose(es.methods.kinds.credit);
  await typeName('Visa 2');
  expect(saveButton()).toBeDisabled();
  await choose('Ana');
  expect(saveButton()).toBeDisabled();
  await choose(es.dateRule.dayOfMonth, 0);
  expect(saveButton()).toBeDisabled();
  await choose(es.dateRule.dayOfMonth, 1);
  await choose('20', 0);
  await choose('5', 1);
  await choose(es.methods.nextPeriod);
  await press(es.settings.save);
  expect(saved()).toMatchObject({
    payerId: 'ana', installments: true, closing: { kind: 'day_of_month', day: 20 }, due: { kind: 'day_of_month', day: 5 },
    firstClosesOn: '2026-12-20', firstCycleOffset: 1,
  });
});

test('al guardar uno nuevo se abre su detalle', async () => {
  jest.mocked(saveMethod).mockImplementation(async () => {
    jest.mocked(fetchMethods).mockResolvedValue([visa, { ...visa, id: 'nuevo-id', name: 'Caja nueva', payerId: null, closing: null, due: null, hasStatements: false }]);
    return { methodId: 'nuevo-id', version: 1 };
  });
  await openAt('nuevo');
  await choose(es.methods.kinds.cash);
  await typeName('Caja nueva');
  await press(es.settings.save);
  expect(await screen.findByRole('button', { name: es.methods.archive })).toBeTruthy();
});

test('agregar una adicional y archivar van en la misma fila', async () => {
  await openAt('nuevo');
  await choose(es.methods.kinds.cash);
  await typeName('Caja nueva');
  jest.mocked(saveMethod).mockImplementation(async () => {
    jest.mocked(fetchMethods).mockResolvedValue([visa, { ...visa, id: 'nuevo-id', name: 'Caja nueva', cards: [] }]);
    return { methodId: 'nuevo-id', version: 1 };
  });
  await press(es.settings.save);
  await screen.findByRole('button', { name: es.methods.addCard });
  expect(screen.getAllByTestId('acciones')).toHaveLength(1);
  expect(screen.getByText(es.methods.noCards)).toBeTruthy();
});

test('"a mano" guarda {"kind":"manual"} y pide la fecha', async () => {
  await openAt('nuevo');
  await choose(es.methods.kinds.credit);
  await typeName('Visa 2');
  await choose('Ana');
  await choose(es.dateRule.manual, 0);
  await choose(es.dateRule.manual, 1);
  expect(screen.getAllByRole('button', { name: es.info.about(es.info.manual) })).toHaveLength(2);
  expect(screen.queryByText(es.dateRule.manualHelp)).toBeNull();
  await fireEvent.press(screen.getAllByRole('button', { name: es.info.about(es.info.manual) })[0]!);
  expect(screen.getByText(es.dateRule.manualHelp)).toBeTruthy();
  await press(es.nav.close);
  expect(saveButton()).toBeDisabled();
  await pickOn(es.methods.firstClosing, '2026-12-17');
  await press(es.settings.save);
  expect(saved()).toMatchObject({ closing: { kind: 'manual' }, due: { kind: 'manual' }, firstClosesOn: '2026-12-17', firstCycleOffset: 0 });
});

test('el primer cierre no deja elegir días pasados', async () => {
  await openAt('nuevo');
  await choose(es.methods.kinds.credit);
  await typeName('Visa 2');
  await choose('Ana');
  await choose(es.dateRule.manual, 0);
  await choose(es.dateRule.manual, 1);
  await openRow(es.methods.firstClosing);
  expect((await screen.findByTestId('calendario')).props.minimumDate).toEqual(toDate('2026-12-02'));
  expect(saveButton()).toBeDisabled();
});

test('"de una persona" pide cuál, y "de quien la usa" no', async () => {
  await openAt('nuevo');
  await choose(es.methods.kinds.cash);
  await typeName('Caja');
  await choose(es.methods.assigned);
  expect(saveButton()).toBeDisabled();
  await choose('Beto');
  await press(es.settings.save);
  expect(saved()).toMatchObject({ splitMode: 'assigned_to_member', assignedId: 'beto' });
});

test('de quien la usa', async () => {
  await openAt('nuevo');
  await choose(es.methods.kinds.cash);
  await typeName('Caja');
  await choose(es.methods.whoUses);
  await press(es.settings.save);
  expect(saved()).toMatchObject({ splitMode: 'assigned_to_member', assignedId: null });
});

test('el detalle abre los datos, y al editar no vuelve a pedir el primer cierre', async () => {
  await openAt('visa');
  await press(es.methods.data);
  await typeName('Visa Oro');
  expect(screen.queryByRole('button', { name: new RegExp(`^${es.methods.firstClosing}:`) })).toBeNull();
  expect(screen.getByRole('radio', { name: es.methods.kinds.credit })).toBeChecked();
  await press(es.settings.save);
  expect(saved()).toMatchObject({ id: 'visa', version: 1, name: 'Visa Oro', payerId: 'ana', firstClosesOn: null, firstCycleOffset: null });
});

test('dejar de ser tarjeta de crédito avisa que se borran los resúmenes estimados', async () => {
  await openAt('visa/datos');
  await choose(es.methods.kinds.debit);
  expect(screen.getByText(es.methods.losesStatements)).toBeTruthy();
});

test('agrega una tarjeta: hace falta quién la usa y un nombre', async () => {
  await openAt('visa');
  await press(es.methods.addCard);
  expect(await screen.findByRole('button', { name: es.methods.saveCard })).toBeDisabled();
  await choose('Beto');
  expect(screen.getByRole('button', { name: es.methods.saveCard })).toBeDisabled();
  await fireEvent.changeText(screen.getByLabelText(es.methods.cardLabel), 'Adicional');
  await press(es.methods.saveCard);
  expect(jest.mocked(saveCard).mock.calls[0]?.[0]).toEqual({
    id: null, version: null, methodId: 'visa', holderId: 'beto', label: 'Adicional', splitMode: null, assignedId: null,
  });
});

const extra = { id: 'c1', holderId: 'beto', label: 'Extra', splitMode: 'ask_always' as const, assignedId: null, version: 1 };

test('una tarjeta se abre, cambia de titular y conserva su reparto', async () => {
  jest.mocked(fetchMethods).mockResolvedValue([{ ...visa, cards: [extra] }]);
  await openAt('visa');
  await press('Extra');
  await choose('Ana');
  await fireEvent.changeText(screen.getByLabelText(es.methods.cardLabel), 'De Ana');
  await press(es.methods.saveCard);
  expect(jest.mocked(saveCard).mock.calls[0]?.[0]).toEqual({
    id: 'c1', version: 1, methodId: 'visa', holderId: 'ana', label: 'De Ana', splitMode: 'ask_always', assignedId: null,
  });
});

test('una tarjeta se archiva con confirmación', async () => {
  jest.mocked(fetchMethods).mockResolvedValue([{ ...visa, cards: [extra] }]);
  await openAt('visa/tarjeta/c1');
  await press(es.methods.archiveCard);
  expect(archiveCard).not.toHaveBeenCalled();
  await press(es.methods.confirmArchive);
  expect(jest.mocked(archiveCard).mock.calls[0]?.[0]).toBe('c1');
});

test('el efectivo no ofrece tarjetas', async () => {
  jest.mocked(fetchMethods).mockResolvedValue([{ ...visa, payerId: null, closing: null, due: null, hasStatements: false }]);
  await openAt('visa');
  await screen.findByRole('button', { name: es.methods.data });
  expect(screen.queryByRole('button', { name: es.methods.addCard })).toBeNull();
});

const wrong: Method = {
  ...visa, payerId: null, closing: null, due: null, hasStatements: false,
  cards: [{ id: 'c1', holderId: 'ana', label: null, splitMode: null, assignedId: null, version: 1 }],
};

test('uno cargado como efectivo se corrige a tarjeta de crédito', async () => {
  jest.mocked(fetchMethods).mockResolvedValue([wrong]);
  await openAt('visa/datos');
  await choose(es.methods.kinds.credit);
  await choose('Ana');
  await choose(es.dateRule.dayOfMonth, 0);
  await choose(es.dateRule.dayOfMonth, 1);
  await press(es.settings.save);
  expect(saved()).toMatchObject({ id: 'visa', payerId: 'ana', installments: true, firstClosesOn: '2027-01-01', firstCycleOffset: 0 });
});

test('las tarjetas que quedaron en un medio sin pagador se pueden abrir', async () => {
  jest.mocked(fetchMethods).mockResolvedValue([wrong]);
  await openAt('visa');
  await press(es.methods.unnamedCard);
  expect(await screen.findByRole('button', { name: es.methods.saveCard })).toBeDisabled();
});

test('el medio se archiva con confirmación', async () => {
  await openAt('visa');
  await press(es.methods.archive);
  expect(archiveMethod).not.toHaveBeenCalled();
  await press(es.methods.confirmArchive);
  expect(jest.mocked(archiveMethod).mock.calls[0]?.[0]).toBe('visa');
});

test('un medio repetido se explica y no se pierde lo escrito', async () => {
  jest.mocked(saveMethod).mockRejectedValue(new ApiError('already_exists'));
  await openAt('nuevo');
  await choose(es.methods.kinds.cash);
  await typeName('Visa');
  await press(es.settings.save);
  expect(await screen.findByText(es.errors.already_exists)).toBeTruthy();
  expect(screen.getByLabelText(es.methods.name).props.value).toBe('Visa');
});

test('un miembro crea el que paga él o alguien a su cargo, y no efectivo', async () => {
  asRole('member');
  await openAt('nuevo');
  await choose(es.methods.kinds.debit);
  expect(screen.queryByRole('radio', { name: es.methods.kinds.cash })).toBeNull();
  expect(screen.getByRole('radio', { name: 'Pozo' })).toBeTruthy();
  expect(screen.queryByRole('radio', { name: 'Beto' })).toBeNull();
  await typeName('Débito');
  await choose('Ana');
  await press(es.settings.save);
  expect(saved()).toMatchObject({ name: 'Débito', payerId: 'ana' });
});

const asBeto = () => jest.mocked(useSession).mockReturnValue({ status: 'signed-in', userId: 'u2', retry: async () => {} });

test('si solo puede pagar una persona, ya viene elegida', async () => {
  asBeto();
  await openAt('nuevo');
  await choose(es.methods.kinds.debit);
  expect(screen.getByRole('radio', { name: 'Beto' })).toBeChecked();
});

test('un miembro no entra al medio que paga otro', async () => {
  asBeto();
  await openAt('visa');
  expect(await screen.findByText(es.members.unavailable)).toBeTruthy();
  expect(screen.getAllByRole('button', { name: es.nav.back })).toHaveLength(2);
});

test('ni a sus datos o tarjetas', async () => {
  asBeto();
  jest.mocked(fetchMethods).mockResolvedValue([{ ...visa, cards: [extra] }]);
  await openAt('visa/datos');
  expect(await screen.findByText(es.members.unavailable)).toBeTruthy();
  expect(screen.queryByLabelText(es.methods.name)).toBeNull();
  expect(screen.queryByLabelText(es.methods.cardLabel)).toBeNull();
});

test('un miembro agrega adicionales al suyo', async () => {
  asBeto();
  jest.mocked(fetchMethods).mockResolvedValue([{ ...visa, payerId: 'beto' }]);
  await openAt('visa');
  await readBehindInfo(es.info.extraCards, es.methods.extraHelp);
  await press(es.methods.addCard);
  await readBehindInfo(es.methods.cardLabel, es.methods.cardLabelHelp);
  await choose('Ana');
  await fireEvent.changeText(screen.getByLabelText(es.methods.cardLabel), 'Adicional');
  await press(es.methods.saveCard);
  expect(jest.mocked(saveCard).mock.calls[0]?.[0]).toMatchObject({ methodId: 'visa', holderId: 'ana' });
});

test('sin resumen, la ayuda de la adicional no habla de resumen', async () => {
  jest.mocked(fetchMethods).mockResolvedValue([{ ...visa, closing: null, due: null, hasStatements: false }]);
  await openAt('visa');
  await readBehindInfo(es.info.extraCards, es.methods.extraHelpDebit);
  expect(screen.queryByText(es.methods.extraHelp)).toBeNull();
});

test('en la lista, un miembro abre solo lo suyo y puede agregar', async () => {
  asBeto();
  jest.mocked(fetchMethods).mockResolvedValue([visa, { ...visa, id: 'deb', name: 'Débito', payerId: 'beto', closing: null, due: null, hasStatements: false }]);
  await renderScreen(Medios);
  expect(await screen.findByRole('button', { name: 'Débito' })).toBeTruthy();
  expect(screen.getByText('Visa')).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Visa' })).toBeNull();
  expect(screen.getByRole('button', { name: es.methods.add })).toBeTruthy();
  expect(screen.getByText(es.methods.ownOnly)).toBeTruthy();
});

test('quien administra no ve esa aclaración', async () => {
  await renderScreen(Medios);
  await screen.findByRole('button', { name: 'Visa' });
  expect(screen.queryByText(es.methods.ownOnly)).toBeNull();
});

test('en la lista se ve la tarjeta que usa cada uno, aunque pague otro', async () => {
  asBeto();
  jest.mocked(fetchMethods).mockResolvedValue([{ ...visa, cards: [extra, { ...extra, id: 'c2', holderId: 'ana', label: 'Titular' }] }]);
  await renderScreen(Medios);
  expect(await screen.findByText(`${es.methods.paidBy('Ana')} · ${es.methods.yourCards(['Extra'])}`)).toBeTruthy();
  expect(screen.queryByText(/Titular/)).toBeNull();
});

test('si usa varias, se ven todas', async () => {
  asBeto();
  jest.mocked(fetchMethods).mockResolvedValue([{ ...visa, cards: [extra, { ...extra, id: 'c2', label: null }] }]);
  await renderScreen(Medios);
  expect(await screen.findByText(`${es.methods.paidBy('Ana')} · Tus tarjetas: Extra, ${es.methods.unnamedCard}`)).toBeTruthy();
});

test('un medio nuevo se abre aunque falle la lista de medios', async () => {
  jest.mocked(fetchMethods).mockRejectedValue(new Error('Network request failed'));
  await renderScreen(Nuevo);
  expect(await screen.findByRole('radio', { name: es.methods.kinds.credit })).toBeTruthy();
});

describe('ediciones a la vez', () => {
  test('si alguien cambió el medio, guardar avisa, muestra lo nuevo y la próxima vez manda la versión nueva', async () => {
    jest.mocked(saveMethod).mockImplementationOnce(async () => {
      jest.mocked(fetchMethods).mockResolvedValue([{ ...visa, name: 'Visa Nueva', version: 2 }]);
      throw new ApiError('stale');
    });
    await openAt('visa/datos');
    await typeName('Visa Oro');
    await press(es.settings.save);
    expect(await screen.findByText(es.errors.stale)).toBeTruthy();
    expect(screen.getByLabelText(es.methods.name).props.value).toBe('Visa Nueva');
    await press(es.settings.save);
    expect(jest.mocked(saveMethod).mock.calls[1]?.[0]).toMatchObject({ id: 'visa', version: 2, name: 'Visa Nueva' });
  });

  test('el formulario avisa la versión que dejó antes de releer, así el cambio propio no se toma por ajeno', async () => {
    jest.mocked(saveMethod).mockResolvedValue({ methodId: 'visa', version: 2 });
    const client = new QueryClient();
    const invalidate = jest.spyOn(client, 'invalidateQueries');
    const onVersion = jest.fn();
    await render(
      <QueryClientProvider client={client}>
        <MethodForm method={visa} members={[ana, beto]} me={ana} today="2026-12-02" onVersion={onVersion} onSaved={() => {}} />
      </QueryClientProvider>,
    );
    await press(es.settings.save);
    await waitFor(() => expect(onVersion).toHaveBeenCalledWith(2));
    expect(onVersion.mock.invocationCallOrder[0]!).toBeLessThan(invalidate.mock.invocationCallOrder[0]!);
  });

  test('una tarjeta también: avisa, muestra lo nuevo y manda la versión nueva', async () => {
    jest.mocked(fetchMethods).mockResolvedValue([{ ...visa, cards: [extra] }]);
    jest.mocked(saveCard).mockImplementationOnce(async () => {
      jest.mocked(fetchMethods).mockResolvedValue([{ ...visa, cards: [{ ...extra, label: 'Otra', version: 2 }] }]);
      throw new ApiError('stale');
    });
    await openAt('visa/tarjeta/c1');
    await fireEvent.changeText(await screen.findByLabelText(es.methods.cardLabel), 'Mía');
    await press(es.methods.saveCard);
    expect(await screen.findByText(es.errors.stale)).toBeTruthy();
    expect(screen.getByLabelText(es.methods.cardLabel).props.value).toBe('Otra');
    await press(es.methods.saveCard);
    expect(jest.mocked(saveCard).mock.calls[1]?.[0]).toMatchObject({ id: 'c1', version: 2, label: 'Otra' });
  });
});
