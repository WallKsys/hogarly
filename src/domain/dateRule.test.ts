import cases from '../../shared-cases/date-rules.json';
import { lastOccurrence, nextOccurrence, resolveDateRule, todayIn, type DateRule, type LocalDate } from '@/domain/dateRule';

const fns: Record<string, (rule: DateRule, date: LocalDate) => LocalDate> = {
  resolveDateRule,
  nextOccurrence,
  lastOccurrence,
};

test.each(cases)('$fn $date', ({ fn, rule, date, expected }) =>
  expect(fns[fn]?.(rule as DateRule, date)).toBe(expected));

test('de noche en Argentina sigue siendo hoy', () =>
  expect(todayIn('America/Argentina/Buenos_Aires', new Date('2026-12-03T01:30:00Z'))).toBe('2026-12-02'));
