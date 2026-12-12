import { ruleText } from '@/features/recurring/ruleText';

test('día del mes', () => expect(ruleText({ kind: 'day_of_month', day: 10 })).toBe('Día 10 de cada mes'));
test('semana y día', () => {
  expect(ruleText({ kind: 'week_of_month', week: '1', weekday: 1 })).toBe('Primer lunes del mes');
  expect(ruleText({ kind: 'week_of_month', week: 'last', weekday: 5 })).toBe('Último viernes del mes');
});
