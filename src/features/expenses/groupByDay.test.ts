import { groupByDay } from '@/features/expenses/groupByDay';
import { es } from '@/i18n/es';

const on = (purchasedOn: string, id: string) => ({ purchasedOn, id });

test('agrupa por día: hoy, ayer y después la fecha', () => {
  const groups = groupByDay([on('2026-12-03', 'a'), on('2026-12-03', 'b'), on('2026-12-02', 'c'), on('2026-11-28', 'd')], '2026-12-03');
  expect(groups.map((g) => g.title)).toEqual([es.expenses.today, es.expenses.yesterday, '28 nov 2026']);
  expect(groups[0]!.items.map((e) => e.id)).toEqual(['a', 'b']);
});

test('ayer cruza el mes', () => {
  expect(groupByDay([on('2026-11-30', 'a')], '2026-12-01')[0]!.title).toBe(es.expenses.yesterday);
});

test('sin movimientos no hay grupos', () => {
  expect(groupByDay([], '2026-12-03')).toEqual([]);
});
