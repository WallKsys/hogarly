import { es } from '@/i18n/es';

test('los valores iniciales del hogar son datos, no lógica', () => {
  expect(es.defaults.cashMethodName).toBe('Efectivo');
  expect(es.defaults.categories.length).toBeGreaterThanOrEqual(5);
  expect(new Set(es.defaults.categories).size).toBe(es.defaults.categories.length);
});
