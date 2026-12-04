// Los casos del reparto de 110_members y 170_initial_weight, con los mismos valores.
import { initialWeight, planSplitChange } from '@/domain/splitChange';

const values = (...pairs: [string, number][]) => pairs.map(([memberId, value]) => ({ memberId, value }));

test('70/30 pasa, en el peso que guarda la base', () => {
  expect(planSplitChange(['a', 'b', 'c'], 'percentage', values(['a', 7000], ['b', 3000], ['c', 0]))).toEqual({
    ok: true, weights: [{ memberId: 'a', weight: 70 }, { memberId: 'b', weight: 30 }, { memberId: 'c', weight: 0 }],
  });
});

test('70/20 no suma 100: dice cuánto falta', () => {
  expect(planSplitChange(['a', 'b'], 'percentage', values(['a', 7000], ['b', 2000]))).toEqual({ ok: false, error: 'split_total', remaining: 1000 });
});

test('en partes iguales participa al menos uno', () => {
  expect(planSplitChange(['a', 'b'], 'equal', values(['a', 1], ['b', 0]))).toEqual({
    ok: true, weights: [{ memberId: 'a', weight: 1 }, { memberId: 'b', weight: 0 }],
  });
  expect(planSplitChange(['a', 'b'], 'equal', values(['a', 0], ['b', 0]))).toEqual({ ok: false, error: 'split_total', remaining: 0 });
});

test.each([
  ['faltan miembros activos', values(['a', 7000], ['b', 3000])],
  ['un miembro repetido', values(['a', 7000], ['a', 3000], ['b', 0])],
  ['alguien que no es un miembro activo (el fondo, uno ajeno)', values(['a', 7000], ['b', 3000], ['c', 0], ['fondo', 0])],
])('%s', (_what, given) => {
  expect(planSplitChange(['a', 'b', 'c'], 'percentage', given)).toEqual({ ok: false, error: 'members_mismatch' });
});

test('quien se suma entra con 1 en partes iguales y con 0 en porcentajes', () => {
  expect(initialWeight('equal')).toBe(1);
  expect(initialWeight('percentage')).toBe(0);
});
