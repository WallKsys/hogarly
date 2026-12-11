import { refundExceeds } from '@/domain/refund';

describe('refundExceeds', () => {
  test('justo el total no supera', () => expect(refundExceeds(10000, [3000, 4000], 3000)).toBe(false));
  test('un centavo más, sí', () => expect(refundExceeds(10000, [3000, 4000], 3001)).toBe(true));
  test('sin reintegros previos', () => {
    expect(refundExceeds(10000, [], 10001)).toBe(true);
    expect(refundExceeds(10000, [], 10000)).toBe(false);
  });
});
