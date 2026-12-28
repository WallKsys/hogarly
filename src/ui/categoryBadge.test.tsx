import { screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import { renderScreen } from '@/test/renderScreen';
import { CategoryBadge } from '@/ui/CategoryBadge';
import { Screen } from '@/ui/controls';
import { palettes } from '@/ui/theme';
import { useScheme } from '@/ui/useScheme';

jest.mock('@/lib/supabase', () => ({ supabase: {} }));
jest.mock('@/ui/useScheme', () => ({ useScheme: jest.fn(() => 'light') }));

beforeEach(() => jest.mocked(useScheme).mockReturnValue('light'));

const badge = () => StyleSheet.flatten(screen.getByTestId('circulo').props.style) as Record<string, unknown>;
const show = (category: { name: string; icon?: string | null }) => renderScreen(() => <Screen><CategoryBadge category={category} /></Screen>);

test('una categoría de ejemplo muestra su imagen sobre el tinte de su grupo', async () => {
  await show({ name: 'Comida' });
  expect(screen.getByTestId('icono-frutas')).toBeTruthy();
  expect(badge().backgroundColor).toBe(palettes.light.tints.comida);
});

test('en oscuro el tinte es el oscuro', async () => {
  jest.mocked(useScheme).mockReturnValue('dark');
  await show({ name: 'Comida' });
  expect(badge().backgroundColor).toBe(palettes.dark.tints.comida);
});

test('un nombre viejo guardado se ve con su equivalente', async () => {
  await show({ name: 'X', icon: 'cart' });
  expect(screen.getByTestId('icono-supermercado')).toBeTruthy();
});

test('sin ícono va la inicial, sobre el fondo suave', async () => {
  await show({ name: 'Mascotas' });
  expect(screen.getByText('M')).toBeTruthy();
  expect(screen.queryByTestId(/^icono-/)).toBeNull();
  expect(badge().backgroundColor).toBe(palettes.light.soft);
});
