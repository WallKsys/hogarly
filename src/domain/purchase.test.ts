import { amountFits, formatAmount, installmentAmounts, installmentNumbers, installmentSeq, parseAmount, payerFor } from '@/domain/purchase';

test.each([
  ['1.250,50', 2, 125050], ['1250.5', 2, 125050], ['1250,5', 2, 125050], ['1250', 2, 125000], ['1 250,50', 2, 125050],
  ['0,05', 2, 5], ['  12 ', 2, 1200], ['1250', 0, 1250], ['1.250', 2, 125000], ['1.250', 3, 1250],
  ['0', 2, null], ['0,00', 2, null], ['12,345', 2, null], ['abc', 2, null], ['', 2, null], ['-5', 2, null],
  ['1,5', 0, null], ['1,2,3', 2, null], ['1250,', 2, null], [',5', 2, null], ['1.2.3', 2, null],
])('parseAmount(%j, %i) = %j', (text, exponent, minor) => expect(parseAmount(text, exponent)).toBe(minor));

test.each([
  [125050, 2, '1.250,50'], [5, 2, '0,05'], [100, 2, '1,00'], [1250, 0, '1.250'], [1234567, 2, '12.345,67'],
  [-125050, 2, '-1.250,50'], [1250, 3, '1,250'],
])('formatAmount(%i, %i) = %s', (minor, exponent, text) => expect(formatAmount(minor, exponent)).toBe(text));

describe('installmentAmounts', () => {
  test('el total se divide y la diferencia de centavos va a la última', () => {
    expect(installmentAmounts({ kind: 'total', minor: 10000 }, 3)).toEqual([3333, 3333, 3334]);
  });
  test('por cuota, todas iguales', () => {
    expect(installmentAmounts({ kind: 'perInstallment', minor: 3333 }, 3)).toEqual([3333, 3333, 3333]);
  });
  test('una sola cuota es el monto', () => {
    expect(installmentAmounts({ kind: 'total', minor: 777 }, 1)).toEqual([777]);
    expect(installmentAmounts({ kind: 'perInstallment', minor: 777 }, 1)).toEqual([777]);
  });
  test('la suma del total es siempre exacta', () => {
    for (const count of [2, 7, 12, 120]) {
      const parts = installmentAmounts({ kind: 'total', minor: 100001 }, count);
      expect(parts).toHaveLength(count);
      expect(parts.reduce((a, b) => a + b, 0)).toBe(100001);
    }
  });
});

test('installmentNumbers va de la cuota inicial a la última', () => {
  expect(installmentNumbers(12, 5)).toEqual([5, 6, 7, 8, 9, 10, 11, 12]);
  expect(installmentNumbers(3, 1)).toEqual([1, 2, 3]);
  expect(installmentNumbers(1, 1)).toEqual([1]);
});

test('installmentSeq: la cuota k cae en el período del primero más k, no en la fecha más k meses', () => {
  expect(installmentSeq(40, 5, 5)).toBe(40);
  expect(installmentSeq(40, 5, 7)).toBe(42);
  expect(installmentSeq(40, 1, 12)).toBe(51);
});

describe('amountFits', () => {
  test('un total tiene que alcanzar para al menos un centavo por cuota', () => {
    expect(amountFits({ kind: 'total', minor: 5 }, 12)).toBe(false);
    expect(amountFits({ kind: 'total', minor: 12 }, 12)).toBe(true);
  });
  test('lo que vale cada cuota siempre alcanza', () => {
    expect(amountFits({ kind: 'perInstallment', minor: 1 }, 12)).toBe(true);
  });
});

describe('payerFor', () => {
  const members = [{ id: 'ana', active: true }, { id: 'beto', active: true }, { id: 'caro', active: true }, { id: 'dora', active: false }];
  const pay = (methodPayerId: string | null, chosenId?: string) => payerFor({ methodPayerId, chosenId, callerId: 'beto', members });
  const invalid = expect.objectContaining({ key: 'rule', data: { reason: 'payer_invalid' } });

  test('el medio con pagador manda: sin elegir o eligiendo el mismo', () => {
    expect(pay('ana')).toBe('ana');
    expect(pay('ana', 'ana')).toBe('ana');
    expect(() => pay('ana', 'beto')).toThrow(invalid);
  });
  test('en efectivo, el elegido o quien carga', () => {
    expect(pay(null, 'caro')).toBe('caro');
    expect(pay(null)).toBe('beto');
  });
  test('quien salió o no es del hogar no puede pagar', () => {
    expect(() => pay('dora')).toThrow(invalid);
    expect(() => pay(null, 'otro')).toThrow(invalid);
  });
});
