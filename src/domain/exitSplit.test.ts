import { exitTakesShare, proposeExitSplit, type SharePerson } from '@/domain/exitSplit';
import type { SplitBasis } from '@/domain/split';

const people = (...pairs: [string, number][]): SharePerson[] => pairs.map(([id, weight]) => ({ id, weight }));
const values = (...pairs: [string, number][]) => pairs.map(([memberId, value]) => ({ memberId, value }));
const total = (v: { value: number }[]) => v.reduce((s, x) => s + x.value, 0);

const cases: [string, SplitBasis, SharePerson[], string, [string, number][], boolean][] = [
  ['en proporción', 'percentage', people(['a', 50], ['b', 30], ['c', 20]), 'c', [['a', 6250], ['b', 3750]], true],
  ['sobrante al mayor resto', 'percentage', people(['a', 0.02], ['b', 0.01], ['c', 99.97]), 'c', [['a', 6667], ['b', 3333]], true],
  ['empate: por id', 'percentage', people(['a', 0.01], ['b', 0.01], ['c', 0.01], ['d', 99.97]), 'd', [['a', 3334], ['b', 3333], ['c', 3333]], true],
  ['empate: por id aunque el orden sea otro', 'percentage', people(['c', 0.01], ['b', 0.01], ['a', 0.01], ['d', 99.97]), 'd', [['c', 3333], ['b', 3333], ['a', 3334]], true],
  ['nadie más tenía parte', 'percentage', people(['a', 0], ['b', 0], ['c', 100]), 'c', [['a', 5000], ['b', 5000]], true],
  ['quien sale no tenía parte', 'percentage', people(['a', 70], ['b', 30], ['c', 0]), 'c', [['a', 7000], ['b', 3000]], false],
  ['la tenía toda quien sale', 'percentage', people(['a', 0], ['b', 100]), 'b', [['a', 10000]], true],
  ['partes iguales, quedan quienes participan', 'equal', people(['a', 1], ['b', 0], ['c', 1]), 'c', [['a', 1], ['b', 0]], false],
  ['partes iguales, participaba solo quien sale', 'equal', people(['a', 0], ['b', 0], ['c', 1]), 'c', [['a', 1], ['b', 1]], true],
];

test.each(cases)('%s', (_name, basis, all, leaver, expected, takes) => {
  const split = proposeExitSplit(basis, all, leaver);
  expect(split).toEqual(values(...expected));
  if (basis === 'percentage') expect(total(split)).toBe(10000);
  expect(exitTakesShare(basis, all, leaver)).toBe(takes);
});

test('sin nadie que quede', () => {
  expect(proposeExitSplit('percentage', people(['a', 100]), 'a')).toEqual([]);
});
