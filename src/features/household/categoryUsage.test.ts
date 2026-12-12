import { countByCategory, gridCategories } from '@/features/household/categoryUsage';
import { PERSISTED_KEYS } from '@/offline/persist';

jest.mock('@/lib/supabase', () => ({ supabase: {} }));

const all = ['Arte', 'Bazar', 'Casa', 'Comida', 'Deporte', 'Estudio', 'Flete', 'Gas', 'Higiene', 'Jardín'].map((name) => ({ id: name, name }));
const names = (result: ReturnType<typeof gridCategories>) => result.shown.map((c) => c.name);

test('una compra en 12 cuotas cuenta una vez, y solo las últimas 100 compras', () => {
  const installments = Array.from({ length: 12 }, () => ({ purchase_id: 'p1', category_id: 'Casa' }));
  expect(countByCategory([...installments, { purchase_id: 'p2', category_id: 'Gas' }])).toEqual({ Casa: 1, Gas: 1 });
  const many = Array.from({ length: 150 }, (_, i) => ({ purchase_id: `p${i}`, category_id: 'Casa' }));
  expect(countByCategory(many)).toEqual({ Casa: 100 });
});

test('con 8 categorías se ven todas', () => {
  expect(gridCategories(all.slice(0, 8), { Gas: 3 }, null)).toEqual({ shown: all.slice(0, 8), more: false });
});

test('con 10, las 7 más usadas, en orden de nombre', () => {
  const usage = { Jardín: 9, Higiene: 8, Gas: 7, Flete: 6, Estudio: 5, Deporte: 4, Comida: 3, Arte: 1 };
  const grid = gridCategories(all, usage, null);
  expect(grid.more).toBe(true);
  expect(names(grid)).toEqual(['Comida', 'Deporte', 'Estudio', 'Flete', 'Gas', 'Higiene', 'Jardín']);
});

test('sin datos de uso, las primeras 7', () => {
  expect(names(gridCategories(all, undefined, null))).toEqual(all.slice(0, 7).map((c) => c.name));
  expect(names(gridCategories(all, {}, null))).toEqual(all.slice(0, 7).map((c) => c.name));
});

test('la elegida que no estaba reemplaza a la última', () => {
  expect(names(gridCategories(all, {}, 'Jardín'))).toEqual(['Arte', 'Bazar', 'Casa', 'Comida', 'Deporte', 'Estudio', 'Jardín']);
  // Una archivada o ya inexistente no ocupa lugar.
  expect(names(gridCategories(all, {}, 'vieja'))).toEqual(all.slice(0, 7).map((c) => c.name));
});

test('el uso se guarda en el celular, para elegir sin señal', () => {
  expect(PERSISTED_KEYS).toContain('category-usage');
});

const withOtros = ['Comida', 'Casa', 'Otros', 'Ropa', 'Salud'].map((name) => ({ id: name, name }));

test('"Otros" va al final aunque por nombre quede antes', () => {
  expect(names(gridCategories(withOtros, undefined, null))).toEqual(['Comida', 'Casa', 'Ropa', 'Salud', 'Otros']);
});

test('también la que lleva su ícono, con otro nombre', () => {
  const list = [{ id: 'v', name: 'Varios', icon: 'shape' }, { id: 'z', name: 'Zapatos' }];
  expect(names(gridCategories(list, undefined, null))).toEqual(['Zapatos', 'Varios']);
});

test('con muchas, "Otros" entre las más usadas también va al final', () => {
  const many = [...all, { id: 'Otros', name: 'Otros' }, { id: 'Zoo', name: 'Zoo' }];
  const grid = gridCategories(many, { Otros: 9, Zoo: 8 }, null);
  expect(names(grid).slice(-2)).toEqual(['Zoo', 'Otros']);
});
