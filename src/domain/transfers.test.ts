import { minimalTransfers, type Debt } from './transfers.ts';

const debt = (debtorId: string, creditorId: string, owedMinor: number): Debt => ({ debtorId, creditorId, owedMinor });
const net = (debts: Debt[]) => {
  const out = new Map<string, number>();
  for (const d of debts) {
    out.set(d.creditorId, (out.get(d.creditorId) ?? 0) + d.owedMinor);
    out.set(d.debtorId, (out.get(d.debtorId) ?? 0) - d.owedMinor);
  }
  return out;
};

test('sin deudas no hay transferencias', () => {
  expect(minimalTransfers([])).toEqual([]);
});

test('una deuda es una transferencia', () => {
  expect(minimalTransfers([debt('a', 'b', 100)])).toEqual([{ fromId: 'a', toId: 'b', amountMinor: 100 }]);
});

test('una cadena A→B→C se salda con una sola transferencia A→C', () => {
  expect(minimalTransfers([debt('a', 'b', 100), debt('b', 'c', 100)])).toEqual([{ fromId: 'a', toId: 'c', amountMinor: 100 }]);
});

test('deudas cruzadas iguales se cancelan', () => {
  expect(minimalTransfers([debt('a', 'b', 50), debt('b', 'a', 50)])).toEqual([]);
});

test('tres deudores de un acreedor son tres transferencias a ese acreedor', () => {
  const result = minimalTransfers([debt('a', 'z', 10), debt('b', 'z', 20), debt('c', 'z', 30)]);
  expect(result).toHaveLength(3);
  expect(result.every((t) => t.toId === 'z')).toBe(true);
});

test('cinco personas: cada neto se conserva y hay a lo sumo personas − 1 transferencias', () => {
  const debts = [debt('a', 'b', 700), debt('b', 'c', 300), debt('c', 'd', 450), debt('e', 'a', 120), debt('d', 'e', 80), debt('e', 'c', 90)];
  const result = minimalTransfers(debts);
  expect(result.length).toBeLessThanOrEqual(4);
  const after = net(result.map((t) => debt(t.fromId, t.toId, t.amountMinor)));
  for (const [id, value] of net(debts)) expect(after.get(id) ?? 0).toBe(value);
});

test('no depende del orden de entrada y desempata por id ascendente', () => {
  const debts = [debt('a', 'x', 10), debt('b', 'y', 10)];
  const first = minimalTransfers(debts);
  expect(minimalTransfers([...debts].reverse())).toEqual(first);
  expect(first).toEqual([{ fromId: 'a', toId: 'x', amountMinor: 10 }, { fromId: 'b', toId: 'y', amountMinor: 10 }]);
});

test('un monto negativo es la deuda inversa', () => {
  expect(minimalTransfers([debt('a', 'b', -100)])).toEqual([{ fromId: 'b', toId: 'a', amountMinor: 100 }]);
});

test('no muta la entrada', () => {
  const debts = [debt('b', 'a', 5), debt('a', 'c', 7)];
  const copy = structuredClone(debts);
  minimalTransfers(debts);
  expect(debts).toEqual(copy);
});
