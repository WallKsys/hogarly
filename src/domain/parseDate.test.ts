import { parseDate } from '@/domain/dateRule';

test.each([
  ['17/12/2026', '2026-12-17'], [' 1/2/2027 ', '2027-02-01'], ['29/02/2028', '2028-02-29'],
  ['29/02/2027', null], ['31/04/2027', null], ['0/1/2027', null], ['17-12-2026', null], ['17/12/26', null], ['', null],
])('%s → %s', (text, expected) => expect(parseDate(text)).toBe(expected));
