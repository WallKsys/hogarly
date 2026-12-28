import { expenseDetail, payerNote } from '@/features/expenses/expenseLine';

const base = { concept: 'Heladera', categoryName: 'Casa', scope: 'common', isRefund: false, visibility: 'open' } as const;

test('el detalle dice la categoría y el alcance', () => {
  expect(expenseDetail(base)).toBe('Casa · Común');
  expect(expenseDetail({ ...base, scope: 'personal' })).toBe('Casa · Personal');
  expect(expenseDetail({ ...base, scope: 'partial' })).toBe('Casa · Algunas personas');
});

test('sin concepto la categoría ya es el nombre y no se repite', () => {
  expect(expenseDetail({ ...base, concept: null })).toBe('Común');
});

test('un reintegro privado lo dice', () => {
  expect(expenseDetail({ ...base, isRefund: true, visibility: 'private' })).toBe('Casa · Común · Reintegro · Privado');
});

test('la nota dice quién pagó, y en un reintegro quién cobró', () => {
  expect(payerNote(base, 'Ana')).toBe('pagó Ana');
  expect(payerNote({ ...base, isRefund: true }, 'Ana')).toBe('cobró Ana');
});

test('sin saber el nombre no hay nota', () => {
  expect(payerNote(base, null)).toBeUndefined();
});
