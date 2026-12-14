import { fireEvent, screen } from '@testing-library/react-native';
import Detalle from '../../../app/configuracion/medio/[id]/index';
import Resumen from '../../../app/configuracion/medio/[id]/resumen/[statementId]';
import Medios from '../../../app/configuracion/medios';
import type { Member } from '@/domain/permissions';
import { useSession } from '@/features/auth/SessionProvider';
import { fetchPeriodSettings } from '@/features/household/period';
import { fetchMembers } from '@/features/members/api';
import { fetchMethods, type Method } from '@/features/payment-methods/api';
import { confirmStatement, fetchStatements, setStatementDates, upcoming } from '@/features/payment-methods/statements';
import { es } from '@/i18n/es';
import { pickOn } from '@/test/form';
import { ApiError } from '@/lib/api';
import { renderScreen } from '@/test/renderScreen';

import Tarjeta from '../../../app/configuracion/medio/[id]/tarjeta/[cardId]';
jest.mock('@/lib/supabase', () => ({ supabase: {} }));
jest.mock('@/features/auth/SessionProvider', () => ({ useSession: jest.fn() }));
jest.mock('@/features/members/api', () => ({ ...jest.requireActual('@/features/members/api'), fetchMembers: jest.fn() }));
jest.mock('@/features/household/period', () => ({ ...jest.requireActual('@/features/household/period'), fetchPeriodSettings: jest.fn() }));
jest.mock('@/features/payment-methods/api', () => ({ ...jest.requireActual('@/features/payment-methods/api'), fetchMethods: jest.fn() }));
jest.mock('@/features/payment-methods/statements', () => ({
  ...jest.requireActual('@/features/payment-methods/statements'),
  fetchStatements: jest.fn(), confirmStatement: jest.fn(), setStatementDates: jest.fn(),
}));

const ana: Member = { id: 'ana', name: 'Ana', kind: 'person', userId: 'u1', role: 'admin', guardianId: null, weight: 1 };
const beto: Member = { ...ana, id: 'beto', name: 'Beto', userId: 'u2', role: 'member' };
const visa: Method = {
  id: 'visa', name: 'Visa', payerId: 'beto', splitMode: 'household_rule', assignedId: null, installments: true,
  closing: { kind: 'day_of_month', day: 20 }, due: { kind: 'day_of_month', day: 5 }, hasStatements: true, cards: [], version: 1,
};
const december = { id: 's1', closesOn: '2026-12-20', dueOn: '2027-01-05', confirmed: false, version: 1 };
const press = async (name: string) => fireEvent.press(await screen.findByRole('button', { name }));
const asUser = (userId: string) => jest.mocked(useSession).mockReturnValue({ status: 'signed-in', userId, retry: async () => {} });
const open = () => renderScreen(Medios, {
  'configuracion/medio/[id]/index': Detalle, 'configuracion/medio/[id]/resumen/[statementId]': Resumen,
}, '/configuracion/medio/visa');
const closing = es.statements.closes('20 dic 2026', '5 ene 2027');

beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  asUser('u1');
  jest.mocked(fetchMembers).mockResolvedValue({ name: 'Casa', basis: 'equal', splitVersion: 1, members: [ana, beto] });
  jest.mocked(fetchPeriodSettings).mockResolvedValue({ rule: { kind: 'day_of_month', day: 25 }, today: '2026-12-02', currentEndsOn: '2026-12-24' });
  jest.mocked(fetchMethods).mockResolvedValue([visa]);
  jest.mocked(fetchStatements).mockResolvedValue([december]);
  jest.mocked(confirmStatement).mockResolvedValue({ version: 2 });
  jest.mocked(setStatementDates).mockResolvedValue({ version: 2 });
});

test('muestra los próximos tres por vencer, y todos se abren', async () => {
  const past = { id: 's0', closesOn: '2026-10-20', dueOn: '2026-11-05', confirmed: true, version: 1 };
  const later = ['2027-01', '2027-02', '2027-03'].map((m, n) => ({ id: `l${n}`, closesOn: `${m}-20`, dueOn: `${m}-28`, confirmed: false, version: 1 }));
  jest.mocked(fetchStatements).mockResolvedValue([past, december, ...later]);
  await open();
  await screen.findByRole('button', { name: closing });
  expect(screen.getAllByText(/^Cierra .* vence /)).toHaveLength(3);
  expect(screen.getByRole('button', { name: es.statements.closes('20 feb 2027', '28 feb 2027') })).toBeTruthy();
  expect(upcoming([past, december, ...later], '2026-12-02').map((s) => s.id)).toEqual(['s1', 'l0', 'l1']);
});

test('se confirma uno estimado', async () => {
  await open();
  await press(closing);
  await press(es.statements.confirm);
  expect(jest.mocked(confirmStatement).mock.calls[0]?.[0]).toEqual({ id: 's1', version: 1 });
});

test('un solo botón: confirmar mientras no se toca nada, guardar al cambiar una fecha', async () => {
  await open();
  await press(closing);
  expect(screen.queryByRole('button', { name: es.statements.saveDates })).toBeNull();
  expect(screen.getByRole('button', { name: es.statements.confirm })).toBeTruthy();
  await pickOn(es.statements.closesField, '2026-12-17');
  expect(screen.queryByRole('button', { name: es.statements.confirm })).toBeNull();
  expect(screen.getByRole('button', { name: es.statements.saveDates })).toBeTruthy();
});

test('se corrigen las fechas', async () => {
  await open();
  await press(closing);
  await pickOn(es.statements.closesField, '2026-12-17');
  await pickOn(es.statements.dueField, '2027-01-04');
  await press(es.statements.saveDates);
  expect(jest.mocked(setStatementDates).mock.calls[0]?.[0]).toEqual({ id: 's1', version: 1, closesOn: '2026-12-17', dueOn: '2027-01-04' });
});

test('un vencimiento anterior al cierre no se manda', async () => {
  await open();
  await press(closing);
  await pickOn(es.statements.closesField, '2027-01-10');
  expect(screen.getByRole('button', { name: es.statements.saveDates })).toBeDisabled();
});

test('un cruce con otro resumen se explica y deja lo escrito', async () => {
  jest.mocked(setStatementDates).mockRejectedValue(new ApiError('rule', { reason: 'crossed_statement' }));
  await open();
  await press(closing);
  await pickOn(es.statements.closesField, '2026-12-17');
  await press(es.statements.saveDates);
  expect(await screen.findByText(es.statements.crossed)).toBeTruthy();
  expect(screen.getByRole('button', { name: `${es.statements.closesField}: 17 dic 2026` })).toBeTruthy();
});

test('el titular que no administra corrige y edita el suyo', async () => {
  asUser('u2');
  await open();
  expect(await screen.findByRole('button', { name: closing })).toBeTruthy();
  expect(screen.getByRole('button', { name: es.methods.data })).toBeTruthy();
  expect(screen.getByRole('button', { name: es.methods.archive })).toBeTruthy();
});

test('quien no es titular ni responsable no ve para corregir', async () => {
  asUser('u2');
  jest.mocked(fetchMethods).mockResolvedValue([{ ...visa, payerId: 'ana' }]);
  await open();
  expect(await screen.findByText(es.members.unavailable)).toBeTruthy();
  expect(screen.getAllByRole('button', { name: es.nav.back })).toHaveLength(2);
});

test.each([['un resumen', '/configuracion/medio/visa/resumen/no-esta'], ['una tarjeta', '/configuracion/medio/visa/tarjeta/no-esta']])('%s que ya no está lo dice y deja volver', async (_name, url) => {
  await renderScreen(Medios, { 'configuracion/medio/[id]/resumen/[statementId]': Resumen, 'configuracion/medio/[id]/tarjeta/[cardId]': Tarjeta }, url);
  expect(await screen.findByText(es.members.unavailable)).toBeTruthy();
  expect(screen.getAllByRole('button', { name: es.nav.back })).toHaveLength(2);
});

test('si alguien lo cambió, guardar avisa, muestra las fechas nuevas y la próxima vez manda la versión nueva', async () => {
  jest.mocked(setStatementDates).mockImplementationOnce(async () => {
    jest.mocked(fetchStatements).mockResolvedValue([{ ...december, closesOn: '2026-12-18', version: 2 }]);
    throw new ApiError('stale');
  });
  await open();
  await press(closing);
  await pickOn(es.statements.closesField, '2026-12-17');
  await press(es.statements.saveDates);
  expect(await screen.findByText(es.errors.stale)).toBeTruthy();
  expect(screen.getByRole('button', { name: `${es.statements.closesField}: 18 dic 2026` })).toBeTruthy();
  // Con las fechas del servidor a la vista no hay qué guardar hasta volver a cambiar una.
  await pickOn(es.statements.closesField, '2026-12-19');
  await pickOn(es.statements.closesField, '2026-12-17');
  await press(es.statements.saveDates);
  expect(jest.mocked(setStatementDates).mock.calls[1]?.[0]).toEqual({ id: 's1', version: 2, closesOn: '2026-12-17', dueOn: '2027-01-05' });
});
