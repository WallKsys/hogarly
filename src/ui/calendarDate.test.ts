import { fromDate, toDate } from '@/ui/calendarDate';

test.each(['2026-01-01', '2026-03-08', '2026-10-01', '2026-12-31'])('%s va y vuelve del calendario sin correrse de día', (day) => {
  const date = toDate(day);
  expect(date.getHours()).toBe(12);
  expect(fromDate(date)).toBe(day);
  // Cerca de la medianoche del celular sigue siendo el mismo día.
  expect(fromDate(new Date(date.getFullYear(), date.getMonth(), date.getDate(), 23, 59))).toBe(day);
});
