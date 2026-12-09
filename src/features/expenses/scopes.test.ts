import { scopeChoices } from '@/features/expenses/scopes';

test('una compra de una cuota: solo "toda la compra"', () => {
  expect(scopeChoices(1, 1)).toEqual(['all']);
});
test('en el medio de las cuotas: esta, siguientes o todas', () => {
  expect(scopeChoices(2, 3)).toEqual(['this', 'following', 'all']);
});
test('en la última no hay "siguientes" aparte de "esta"', () => {
  expect(scopeChoices(3, 3)).toEqual(['this', 'all']);
});
test('en la primera de varias, "siguientes" es lo mismo que "todas" pero sigue siendo una opción clara', () => {
  expect(scopeChoices(1, 3)).toEqual(['this', 'following', 'all']);
});
