import { es } from '@/i18n/es';
import { formatShortMoney } from '@/i18n/format';

test('los valores iniciales del hogar son datos, no lógica', () => {
  expect(es.defaults.cashMethodName).toBe('Efectivo');
  expect(es.defaults.categories.length).toBeGreaterThanOrEqual(5);
  expect(new Set(es.defaults.categories).size).toBe(es.defaults.categories.length);
});

test.each([
  [95000, 'ARS 950'], [99950, 'ARS 1 mil'], [950000, 'ARS 9,5 mil'], [1000000, 'ARS 10 mil'], [21000000, 'ARS 210 mil'],
  [99999900, 'ARS 1 M'], [130000000, 'ARS 1,3 M'], [-100000, 'ARS -1 mil'],
])('en una columna angosta %s centavos es %s', (minor, shown) => {
  expect(formatShortMoney(minor, 'ARS')).toBe(shown);
});

test('una moneda sin centavos se abrevia con sus unidades', () => {
  expect(formatShortMoney(210000, 'CLP')).toBe('CLP 210 mil');
});
