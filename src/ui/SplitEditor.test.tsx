import { fireEvent, render, screen } from '@testing-library/react-native';
import { SplitEditor, type SplitRow } from '@/ui/SplitEditor';

const row = (id: string, label: string, percentText: string, participates = true): SplitRow => ({ id, label, percentText, participates });
const handlers = { onBasisChange: jest.fn(), onRowChange: jest.fn(), onContinue: jest.fn() };
const show = (basis: 'equal' | 'percentage', rows: SplitRow[], busy = false) =>
  render(<SplitEditor basis={basis} rows={rows} busy={busy} continueLabel="Seguir" {...handlers} />);
const button = () => screen.getByRole('button', { name: 'Seguir' });

beforeEach(() => jest.clearAllMocks());

test('con 60 y 30 avisa y no deja seguir', async () => {
  await show('percentage', [row('1', 'Ana', '60'), row('2', 'Abuela', '30')]);
  expect(screen.getByText('Falta 10 %')).toBeTruthy();
  expect(button()).toBeDisabled();
});

test('con 60 y 40 deja seguir con los valores en centésimas', async () => {
  await show('percentage', [row('1', 'Ana', '60'), row('2', 'Abuela', '40')]);
  expect(button()).toBeEnabled();
  await fireEvent.press(button());
  expect(handlers.onContinue).toHaveBeenCalledWith([6000, 4000]);
});

test('un porcentaje mal escrito no deja seguir', async () => {
  await show('percentage', [row('1', 'Ana', '66,667'), row('2', 'Abuela', '33,333')]);
  expect(button()).toBeDisabled();
});

test('en partes iguales manda 1 o 0 y exige que alguien participe', async () => {
  await show('equal', [row('1', 'Ana', '', true), row('2', 'Abuela', '', false)]);
  await fireEvent.press(button());
  expect(handlers.onContinue).toHaveBeenCalledWith([1, 0]);
  await screen.rerender(<SplitEditor basis="equal" rows={[row('1', 'Ana', '', false)]} continueLabel="Seguir" {...handlers} />);
  expect(button()).toBeDisabled();
});

test('mientras se crea, no se puede volver a tocar', async () => {
  await show('equal', [row('1', 'Ana', '')], true);
  expect(button()).toBeDisabled();
});
