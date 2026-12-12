import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { es } from '@/i18n/es';
import { CATEGORY_ICONS, categoryIcon } from '@/ui/categoryIcons';

test('son 24, existen en la fuente, no se repiten y tienen nombre', () => {
  expect(CATEGORY_ICONS).toHaveLength(24);
  expect(new Set(CATEGORY_ICONS.map((i) => i.name)).size).toBe(24);
  for (const { name, label } of CATEGORY_ICONS) {
    expect({ name, known: name in MaterialCommunityIcons.glyphMap, label: label.length > 0 }).toEqual({ name, known: true, label: true });
  }
});

test.each([
  ['Comida', null, 'food-apple'], ['  salud ', undefined, 'heart-pulse'], ['Mascotas', 'paw', 'paw'], ['Comida', 'cart', 'cart'],
  ['Mascotas', null, null], ['Mascotas', 'no-existe', null], ['Ropa', 'no-existe', 'tshirt-crew'],
])('%s con %s usa %s', (name, icon, expected) => {
  expect(categoryIcon({ name, ...(icon !== undefined && { icon }) })).toBe(expected);
});

test('las ocho categorías de ejemplo tienen ícono', () => {
  for (const name of es.defaults.categories) expect({ name, icon: categoryIcon({ name }) !== null }).toEqual({ name, icon: true });
});

test('"Otros" no usa puntos suspensivos, que se leen como "ver más"', () => {
  expect(categoryIcon({ name: 'Otros' })).toBe('shape');
  expect(CATEGORY_ICONS.map((i) => i.name)).not.toContain('dots-horizontal');
});
