import { checkSplit, fromWeight, isEqualValues, parsePercent, toWeight } from '@/domain/split';

test.each([
  ['33,33', 3333], ['33.33', 3333], ['60', 6000], ['0', 0], ['100', 10000],
  ['33,333', null], ['-5', null], ['101', null], ['', null], ['abc', null],
])('%s', (text, n) => expect(parsePercent(text)).toBe(n));

test.each([
  ['percentage', [6000, 4000], { ok: true }],
  ['percentage', [3333, 3333, 3333], { ok: false, remaining: 1 }],
  ['percentage', [6000, 5000], { ok: false, remaining: -1000 }],
  ['equal', [1, 1, 0], { ok: true }],
  ['equal', [0, 0], { ok: false, remaining: 0 }],
] as const)('%s %j', (basis, values, out) => expect(checkSplit(basis, [...values])).toEqual(out));

test.each([
  ['percentage', 3333, 33.33], ['percentage', 10000, 100], ['equal', 1, 1], ['equal', 0, 0],
] as const)('%s: %s se guarda como %s y se lee igual', (basis, value, weight) => {
  expect(toWeight(basis, value)).toBe(weight);
  expect(fromWeight(basis, weight)).toBe(value);
});

test.each([
  [[0, 1, 1], true], [[], true], [[0, 2], false], [[0.5], false],
])('en partes iguales solo 0 o 1: %j', (values, expected) => {
  expect(isEqualValues(values as number[])).toBe(expected);
});
