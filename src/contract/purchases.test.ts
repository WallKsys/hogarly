import { contract } from '@/contract';

const id = (n: number) => `a000000${n}-0000-4000-8000-000000000000`;
const simple = {
  id: id(1), purchasedOn: '2026-12-03', methodId: id(2), categoryId: id(3),
  amount: { kind: 'total', minor: 125050 }, split: { scope: 'common' },
};
const create = (change: Record<string, unknown> = {}) => contract.createPurchase.input.safeParse({ ...simple, ...change });

describe('createPurchase', () => {
  test('una compra común simple', () => {
    const parsed = create();
    expect(parsed.success).toBe(true);
  });

  test('una compra en 12 cuotas desde la 5, con tarjeta, concepto y algunas personas', () => {
    const parsed = create({
      cardId: id(4), concept: '  Heladera ', installments: { count: 12, first: 5 }, shiftStatement: true,
      split: { scope: 'partial', basis: 'percentage', parts: [{ memberId: id(5), value: 6500 }, { memberId: id(6), value: 3500 }] },
    });
    expect(parsed.success && parsed.data.concept).toBe('Heladera');
  });

  test('offline: true pasa y un valor que no es booleano no', () => {
    expect(create({ offline: true }).success).toBe(true);
    expect(create({ offline: 'si' }).success).toBe(false);
  });

  test('personal con una persona', () => {
    expect(create({ split: { scope: 'personal', memberId: id(5) } }).success).toBe(true);
  });

  test.each([
    ['cantidad de cuotas 0', { installments: { count: 0, first: 1 } }],
    ['121 cuotas', { installments: { count: 121, first: 1 } }],
    ['primera cuota mayor que la cantidad', { installments: { count: 3, first: 4 } }],
    ['monto 0', { amount: { kind: 'total', minor: 0 } }],
    ['monto con decimales', { amount: { kind: 'total', minor: 10.5 } }],
    ['id que no es guid', { id: 'abc' }],
    ['fecha inválida', { purchasedOn: '03/12/2026' }],
    ['campo de más', { montoRepartido: 5 }],
    ['algunas personas sin partes', { split: { scope: 'partial', basis: 'equal', parts: [] } }],
    ['concepto de más de 120', { concept: 'x'.repeat(121) }],
  ])('rechaza %s', (_name, change) => expect(create(change).success).toBe(false));
});

describe('updatePurchase', () => {
  const update = (change: Record<string, unknown> = {}) =>
    contract.updatePurchase.input.safeParse({
      purchaseId: id(1), version: 3, scope: 'following', installmentNumber: 2, changes: { concept: 'Nuevo' }, ...change,
    });

  test('una edición válida', () => expect(update().success).toBe(true));
  test('sin ningún cambio no vale', () => expect(update({ changes: {} }).success).toBe(false));
  test('el alcance es esta, siguientes o todas', () => expect(update({ scope: 'algunas' }).success).toBe(false));
  test('la fecha se cambia; el medio no', () => {
    expect(update({ changes: { purchasedOn: '2026-12-01' } }).success).toBe(true);
    expect(update({ changes: { methodId: id(2) } }).success).toBe(false);
  });
});

test('deletePurchase y moveToNextStatement llevan la versión que se abrió', () => {
  expect(contract.deletePurchase.input.safeParse({ purchaseId: id(1), version: 1, scope: 'all', installmentNumber: 1 }).success).toBe(true);
  expect(contract.deletePurchase.input.safeParse({ purchaseId: id(1), scope: 'all', installmentNumber: 1 }).success).toBe(false);
  expect(contract.moveToNextStatement.input.safeParse({ purchaseId: id(1), version: 1, shifted: true }).success).toBe(true);
  expect(contract.moveToNextStatement.input.safeParse({ purchaseId: id(1), version: 1 }).success).toBe(false);
});

describe('createRefund', () => {
  const linked = { id: id(1), purchasedOn: '2026-12-03', methodId: id(2), amount: 6000, refundOf: id(7) };
  const loose = { id: id(1), purchasedOn: '2026-12-03', methodId: id(2), amount: 6000, categoryId: id(3), split: { scope: 'common' } };
  const refund = (base: Record<string, unknown>, change: Record<string, unknown> = {}) =>
    contract.createRefund.input.safeParse({ ...base, ...change });

  test('vinculado: sin categoría ni reparto', () => expect(refund(linked).success).toBe(true));
  test('sin vincular: con categoría y reparto', () => expect(refund(loose).success).toBe(true));
  test('vinculado puede decir en qué moneda se escribió', () => expect(refund(linked, { currencyCode: 'USD' }).success).toBe(true));
  test('vinculado con categoría no vale', () => expect(refund(linked, { categoryId: id(3) }).success).toBe(false));
  test('vinculado con reparto no vale', () => expect(refund(linked, { split: { scope: 'common' } }).success).toBe(false));
  test('sin vincular sin categoría no vale', () => expect(refund({ ...loose, categoryId: undefined }).success).toBe(false));
  test('sin vincular sin reparto no vale', () => expect(refund({ ...loose, split: undefined }).success).toBe(false));
  test.each([0, -5, 10.5])('el monto %s no vale (va positivo y entero)', (amount) => expect(refund(linked, { amount }).success).toBe(false));
  test('no lleva cuotas', () => expect(refund(linked, { installments: { count: 2, first: 1 } }).success).toBe(false));
});

describe('deletePurchase con reintegros', () => {
  const del = (change: Record<string, unknown> = {}) =>
    contract.deletePurchase.input.safeParse({ purchaseId: id(1), version: 1, scope: 'all', installmentNumber: 1, ...change });
  test.each(['keep', 'delete'])('refunds: %s', (refunds) => expect(del({ refunds }).success).toBe(true));
  test('otro valor no vale', () => expect(del({ refunds: 'todos' }).success).toBe(false));
  test('es opcional', () => expect(del().success).toBe(true));
});
