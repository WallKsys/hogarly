import { byCurrency } from './currencies';

const codes = (items: { currencyCode: string }[], first: string) => byCurrency(items, first).map((g) => g.currencyCode);

test('agrupa por moneda, con la del hogar adelante y el resto por código', () => {
  const items = [{ currencyCode: 'USD', n: 1 }, { currencyCode: 'ARS', n: 2 }, { currencyCode: 'BRL', n: 3 }, { currencyCode: 'USD', n: 4 }];
  expect(codes(items, 'ARS')).toEqual(['ARS', 'BRL', 'USD']);
  expect(byCurrency(items, 'ARS')[2]!.items.map((i) => i.n)).toEqual([1, 4]);
});

test('sin la del hogar entre las presentes, van por código; sin nada, nada', () => {
  expect(codes([{ currencyCode: 'USD' }, { currencyCode: 'BRL' }], 'ARS')).toEqual(['BRL', 'USD']);
  expect(byCurrency([], 'ARS')).toEqual([]);
});
