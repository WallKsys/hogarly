import { occurrenceDate, periodsDue, startAllowed } from '@/domain/recurring';
import type { Cycle } from '@/domain/cycles';

const cycle = (startsOn: string, endsOn: string, seq = 0): Cycle => ({ seq, startsOn, endsOn });
const day = (n: number) => ({ kind: 'day_of_month', day: n }) as const;

describe('occurrenceDate', () => {
  const dec = cycle('2026-12-25', '2027-01-24');
  test('una fecha de enero cae en enero', () => expect(occurrenceDate(day(10), dec)).toBe('2027-01-10'));
  test('una fecha de diciembre cae en diciembre', () => expect(occurrenceDate(day(28), dec)).toBe('2026-12-28'));
  test('el primer día del período cuenta', () => expect(occurrenceDate(day(25), dec)).toBe('2026-12-25'));
  test('el día 31 en febrero es el 28', () => expect(occurrenceDate(day(31), cycle('2027-02-01', '2027-02-28'))).toBe('2027-02-28'));
  test('si la regla no cae adentro, el último día del período', () => {
    expect(occurrenceDate(day(20), cycle('2027-01-21', '2027-02-19'))).toBe('2027-02-19');
  });
  test('último lunes del mes dentro del período', () => {
    expect(occurrenceDate({ kind: 'week_of_month', week: 'last', weekday: 1 }, cycle('2027-02-01', '2027-02-28'))).toBe('2027-02-22');
  });
});

describe('periodsDue', () => {
  const cycles = [cycle('2026-10-25', '2026-11-24', -1), cycle('2026-11-25', '2026-12-24', 0), cycle('2026-12-25', '2027-01-24', 1)];
  const base = { rule: day(10), cycles, startsOn: '2026-10-01', endsOn: null, today: '2027-01-05' };
  test('uno por período que ya empezó', () => {
    expect(periodsDue(base).map((p) => p.expectedOn)).toEqual(['2026-11-10', '2026-12-10', '2027-01-10']);
  });
  test('los períodos que todavía no empezaron no entran', () => {
    expect(periodsDue({ ...base, today: '2026-12-24' }).map((p) => p.cycle.seq)).toEqual([-1, 0]);
  });
  test('si la fecha esperada queda antes de starts_on, ese período no entra y el siguiente sí', () => {
    expect(periodsDue({ ...base, startsOn: '2026-11-15' }).map((p) => p.expectedOn)).toEqual(['2026-12-10', '2027-01-10']);
  });
  test('con ends_on no entran los períodos posteriores', () => {
    expect(periodsDue({ ...base, endsOn: '2026-12-20' }).map((p) => p.expectedOn)).toEqual(['2026-11-10', '2026-12-10']);
  });
});

test.each([
  ['antes del período en curso', '2026-11-30', false],
  ['desde que empieza el período en curso', '2026-12-01', true],
  ['366 días hacia adelante', '2027-12-14', true],
  ['más lejos', '2027-12-15', false],
])('un fijo puede empezar %s: %s → %s', (_case, startsOn, allowed) => {
  expect(startAllowed(startsOn, { currentStartsOn: '2026-12-01', today: '2026-12-13' })).toBe(allowed);
});
