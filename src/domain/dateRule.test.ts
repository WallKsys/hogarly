import cases from '../../shared-cases/date-rules.json';
import { lastOccurrence, nextOccurrence, nextPeriod, resolveDateRule, todayIn, type DateRule, type LocalDate } from '@/domain/dateRule';

const fns: Record<string, (rule: DateRule, date: LocalDate) => LocalDate> = {
  resolveDateRule,
  nextOccurrence,
  lastOccurrence,
};

test.each(cases)('$fn $date', ({ fn, rule, date, expected }) =>
  expect(fns[fn]?.(rule as DateRule, date)).toBe(expected));

test('de noche en Argentina sigue siendo hoy', () =>
  expect(todayIn('America/Argentina/Buenos_Aires', new Date('2026-12-03T01:30:00Z'))).toBe('2026-12-02'));

test('el período de empalme dura al menos 15 días y llega hasta la víspera del próximo inicio', () => {
  expect(nextPeriod({ kind: 'day_of_month', day: 25 }, '2026-12-09')).toEqual({ startsOn: '2026-12-10', endsOn: '2026-12-24' });
  expect(nextPeriod({ kind: 'day_of_month', day: 25 }, '2026-12-10')).toEqual({ startsOn: '2026-12-11', endsOn: '2027-01-24' });
  expect(nextPeriod({ kind: 'day_of_month', day: 5 }, '2026-12-24')).toEqual({ startsOn: '2026-12-25', endsOn: '2027-02-04' });
  expect(nextPeriod({ kind: 'day_of_month', day: 10 }, '2026-12-24')).toEqual({ startsOn: '2026-12-25', endsOn: '2027-01-09' });
});
