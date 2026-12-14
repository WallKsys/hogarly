import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { EditStatement } from '@/features/payment-methods/EditStatement';
import { confirmStatement, setStatementDates, type Statement } from '@/features/payment-methods/statements';
import { es } from '@/i18n/es';
import { pickOn } from '@/test/form';

jest.mock('@/lib/supabase', () => ({ supabase: {} }));
jest.mock('@/features/payment-methods/statements', () => ({ confirmStatement: jest.fn(), setStatementDates: jest.fn() }));

const december: Statement = { id: 's1', closesOn: '2026-12-20', dueOn: '2027-01-05', confirmed: false, version: 1 };
const client = new QueryClient();
const editor = (statement: Statement) => (
  <QueryClientProvider client={client}><EditStatement statement={statement} onClose={() => {}} /></QueryClientProvider>
);

const row = (label: string, value: string) => screen.getByRole('button', { name: `${label}: ${value}` });

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(confirmStatement).mockResolvedValue({ version: 2 });
  jest.mocked(setStatementDates).mockResolvedValue({ version: 2 });
});

test('las fechas del resumen se eligen en el calendario y se mandan igual', async () => {
  await render(editor(december));
  await pickOn(es.statements.closesField, '2026-12-22');
  await pickOn(es.statements.dueField, '2027-01-06');
  await fireEvent.press(screen.getByRole('button', { name: es.statements.saveDates }));
  expect(jest.mocked(setStatementDates).mock.calls[0]?.[0]).toEqual({ id: 's1', version: 1, closesOn: '2026-12-22', dueOn: '2027-01-06' });
});

test('con las fechas cambiadas no se confirma lo guardado: se guarda lo escrito', async () => {
  await render(editor(december));
  await pickOn(es.statements.closesField, '2026-12-17');
  expect(screen.queryByRole('button', { name: es.statements.confirm })).toBeNull();
  await fireEvent.press(screen.getByRole('button', { name: es.statements.saveDates }));
  expect(confirmStatement).not.toHaveBeenCalled();
  expect(jest.mocked(setStatementDates).mock.calls[0]?.[0]).toEqual({ id: 's1', version: 1, closesOn: '2026-12-17', dueOn: '2027-01-05' });
});

test('al volver a las fechas guardadas, se puede confirmar de nuevo', async () => {
  await render(editor(december));
  await pickOn(es.statements.closesField, '2026-12-17');
  await pickOn(es.statements.closesField, '2026-12-20');
  expect(screen.getByRole('button', { name: es.statements.confirm })).toBeTruthy();
});

test('si el resumen cambia mientras está abierto, muestra las fechas nuevas', async () => {
  const view = await render(editor(december));
  await view.rerender(editor({ ...december, closesOn: '2026-12-18', dueOn: '2027-01-04' }));
  expect(row(es.statements.closesField, '18 dic 2026')).toBeTruthy();
  expect(row(es.statements.dueField, '4 ene 2027')).toBeTruthy();
});

test('lo que ya se escribió no se pisa', async () => {
  const view = await render(editor(december));
  await pickOn(es.statements.closesField, '2026-12-17');
  await view.rerender(editor({ ...december, closesOn: '2026-12-18' }));
  expect(row(es.statements.closesField, '17 dic 2026')).toBeTruthy();
  expect(screen.queryByRole('button', { name: es.statements.confirm })).toBeNull();
});

test('con un vencimiento que no es posterior al cierre, dice por qué no se guarda', async () => {
  await render(editor({ ...december, dueOn: '2026-12-20' }));
  expect(screen.getByText(es.statements.dueBeforeClose)).toBeTruthy();
  expect(screen.getByRole('button', { name: es.statements.saveDates })).toBeDisabled();
});
