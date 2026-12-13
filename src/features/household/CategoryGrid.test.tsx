import { fireEvent, screen, within } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import { useState } from 'react';
import { es } from '@/i18n/es';
import { renderScreen } from '@/test/renderScreen';
import { CategoryGrid } from '@/features/household/CategoryGrid';
import { Screen } from '@/ui/controls';
import { palettes } from '@/ui/theme';

jest.mock('@/lib/supabase', () => ({ supabase: {} }));
jest.mock('@/features/members/useMembers', () => ({ useMembers: () => ({ isAdmin: true }) }));

const all = ['Arte', 'Bazar', 'Café', 'Comida', 'Deporte', 'Estudio', 'Flete', 'Gas', 'Higiene', 'Jardín'].map((name) => ({ id: name, name }));
const onPick = jest.fn();

function Grid({ categories = all, usage = {} }: { categories?: typeof all; usage?: Record<string, number> }) {
  const [value, setValue] = useState<string | null>(categories[0]!.id);
  return <Screen><CategoryGrid categories={categories} usage={usage} value={value} onChange={(id) => { onPick(id); setValue(id); }} /></Screen>;
}

beforeEach(() => jest.clearAllMocks());

test('con 8 se ven todas, sin "Todas", y se elige una', async () => {
  await renderScreen(() => <Grid categories={all.slice(0, 8)} />);
  expect(screen.getAllByRole('radio')).toHaveLength(8);
  expect(screen.queryByRole('button', { name: es.categories.all })).toBeNull();
  await fireEvent.press(screen.getByRole('radio', { name: 'Gas' }));
  expect(screen.getByRole('radio', { name: 'Gas' })).toBeChecked();
});

test('con más, 7 y "Todas"; la elegida desde ahí queda en la grilla y marcada', async () => {
  await renderScreen(() => <Grid />);
  expect(screen.getAllByRole('radio')).toHaveLength(7);
  await fireEvent.press(screen.getByRole('button', { name: es.categories.all }));
  await fireEvent.press(within(screen.getByTestId('hoja')).getByRole('radio', { name: 'Jardín' }));
  expect(onPick).toHaveBeenCalledWith('Jardín');
  expect(screen.queryByTestId('hoja')).toBeNull();
  expect(screen.getByRole('radio', { name: 'Jardín' })).toBeChecked();
  expect(screen.getAllByRole('radio')).toHaveLength(7);
});

test('la búsqueda no distingue acentos ni mayúsculas', async () => {
  await renderScreen(() => <Grid />);
  await fireEvent.press(screen.getByRole('button', { name: es.categories.all }));
  await fireEvent.changeText(screen.getByLabelText(es.categories.search), 'cafe');
  const found = within(screen.getByTestId('hoja')).getAllByRole('radio');
  expect(found).toHaveLength(1);
  expect(found[0]).toHaveAccessibleName('Café');
});

test('en "Todas", "Otros" también va al final', async () => {
  const categories = [...all.slice(0, 3), { id: 'Otros', name: 'Otros' }, ...all.slice(3)];
  await renderScreen(() => <Grid categories={categories} />);
  await fireEvent.press(screen.getByRole('button', { name: es.categories.all }));
  const list = within(screen.getByTestId('hoja')).getAllByRole('radio');
  expect(list.at(-1)).toHaveAccessibleName('Otros');
});

const grid = () => screen.getByLabelText(es.expenses.category);

test('"Nueva" va en el título: no ocupa lugar en la grilla', async () => {
  await renderScreen(() => <Grid categories={all.slice(0, 8)} />);
  expect(screen.getByRole('button', { name: es.categories.new })).toBeTruthy();
  expect(within(grid()).queryByRole('button', { name: es.categories.new })).toBeNull();
});

test.each([[1, '25%'], [2, '33.33%']])('con letra %s las casillas llenan la fila (%s cada una), sin margen de sobra', async (fontScale, width) => {
  const spy = jest.spyOn(require('react-native/Libraries/Utilities/useWindowDimensions'), 'default')
    .mockReturnValue({ width: 400, height: 800, scale: 2, fontScale });
  await renderScreen(() => <Grid categories={all.slice(0, 8)} />);
  const [cell] = grid().children;
  expect(StyleSheet.flatten((cell as unknown as { props: { style: never } }).props.style)).toMatchObject({ width });
  spy.mockRestore();
});

test('"Nueva" es un botón, no un texto suelto', async () => {
  await renderScreen(() => <Grid />);
  const style = StyleSheet.flatten(screen.getByRole('button', { name: es.categories.new }).props.style as never) as Record<string, unknown>;
  expect([palettes.light.soft, palettes.dark.soft]).toContain(style.backgroundColor);
});
