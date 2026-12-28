import { es } from '@/i18n/es';
import { CATEGORY_ICON_SET } from '@/ui/categoryIconSet';
import { categoryIcon, isCatchAll, LEGACY_ICONS } from '@/ui/categoryIcons';

test.each([
  ['Comida', null, 'frutas'], ['  salud ', undefined, 'medico'], ['Mascotas', 'mascotas', 'mascotas'], ['Comida', 'cart', 'supermercado'],
  ['Comida', 'supermercado', 'supermercado'], ['Mascotas', null, null], ['Mascotas', 'no-existe', null], ['Ropa', 'no-existe', 'ropa'],
])('%s con %s usa %s', (name, icon, expected) => {
  expect(categoryIcon({ name, ...(icon !== undefined && { icon }) })).toBe(expected);
});

test('las ocho categorías de ejemplo tienen ícono', () => {
  for (const name of es.defaults.categories) expect({ name, icon: categoryIcon({ name }) !== null }).toEqual({ name, icon: true });
});

test('"Otros" usa la imagen otros y va al final', () => {
  expect(categoryIcon({ name: 'Otros' })).toBe('otros');
  expect(isCatchAll({ name: 'Varios', icon: 'otros' })).toBe(true);
  expect(isCatchAll({ name: 'Comida' })).toBe(false);
});

test('los 24 nombres viejos tienen equivalente en el set', () => {
  const keys = new Set<string>(CATEGORY_ICON_SET.map((i) => i.key));
  expect(Object.keys(LEGACY_ICONS)).toHaveLength(24);
  for (const [old, now] of Object.entries(LEGACY_ICONS)) expect({ old, known: keys.has(now) }).toEqual({ old, known: true });
});
