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

// Lo que probaba 10_date_rules sobre private.resolve_date_rule, que ya no está en la base.
test('semana y día de la semana caen siempre en su mes, su semana y su día, durante 40 años', () => {
  const wrong: string[] = [];
  for (let month = 0; month < 40 * 12; month++) {
    const inMonth = new Date(Date.UTC(2020, month, 1)).toISOString().slice(0, 10);
    for (const week of ['1', '2', '3', '4', 'last'] as const) {
      for (const weekday of [1, 2, 3, 4, 5, 6, 7] as const) {
        const date = resolveDateRule({ kind: 'week_of_month', week, weekday }, inMonth);
        const d = new Date(`${date}T00:00:00Z`);
        const dayOfMonth = d.getUTCDate();
        const lastDay = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
        const ok = (d.getUTCDay() || 7) === weekday
          && date.slice(0, 7) === inMonth.slice(0, 7)
          && (week === 'last' ? dayOfMonth > lastDay - 7 : Math.floor((dayOfMonth - 1) / 7) === Number(week) - 1);
        if (!ok) wrong.push(`${week}/${weekday} ${inMonth}: ${date}`);
      }
    }
  }
  expect(wrong).toEqual([]);
});
