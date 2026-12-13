import { presetRange, startOfMonth } from '@/features/expenses/searchDates';

test('startOfMonth devuelve el primero del mes', () => {
  expect(startOfMonth('2026-12-15')).toBe('2026-12-01');
  expect(startOfMonth('2026-01-01')).toBe('2026-01-01');
});

test('presetRange calcula los rangos de búsqueda', () => {
  expect(presetRange('all', '2026-12-15')).toEqual({ from: null, to: null });
  expect(presetRange('thisMonth', '2026-12-15')).toEqual({ from: '2026-12-01', to: '2026-12-15' });
  expect(presetRange('lastMonth', '2026-12-15')).toEqual({ from: '2026-11-01', to: '2026-11-30' });
  expect(presetRange('lastMonth', '2026-01-10')).toEqual({ from: '2025-12-01', to: '2025-12-31' });
  expect(presetRange('lastMonth', '2024-03-05')).toEqual({ from: '2024-02-01', to: '2024-02-29' });
  expect(presetRange('last3Months', '2026-12-15')).toEqual({ from: '2026-09-15', to: '2026-12-15' });
});
