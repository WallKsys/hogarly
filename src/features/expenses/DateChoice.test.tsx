import { act, renderHook } from '@testing-library/react-native';
import { localToday, useDateChoice } from '@/features/expenses/DateChoice';
import type { HouseholdInfo } from '@/features/expenses/api';

const AR = 'America/Argentina/Buenos_Aires';
const info = (over: Partial<HouseholdInfo> = {}): HouseholdInfo => ({
  currencyCode: 'ARS', exponent: 2, today: '2026-12-10', period: { startsOn: '2026-11-25', endsOn: '2026-12-24' }, timeZone: AR, ...over,
});
// 12:00 en Buenos Aires (UTC-3).
const NOW = new Date('2026-12-12T15:00:00Z');

describe('"hoy" sin señal', () => {
  test('con la lectura guardada de hace dos días, hoy es el de la zona del hogar', () => {
    expect(localToday(info(), NOW)).toBe('2026-12-12');
  });

  test('si la lectura es más nueva que el reloj, gana la lectura; sin zona, también', () => {
    expect(localToday(info({ today: '2026-12-14' }), NOW)).toBe('2026-12-14');
    const { timeZone: _none, ...withoutZone } = info();
    expect(localToday(withoutZone, NOW)).toBe('2026-12-10');
  });

  test('cerca de la medianoche en UTC sigue contando la fecha del hogar', () => {
    expect(localToday(info({ today: '2026-12-01' }), new Date('2026-12-12T01:30:00Z'))).toBe('2026-12-11');
  });

  test('Hoy, Ayer y el chequeo de futuro salen de ese hoy', async () => {
    const { result } = await renderHook(() => useDateChoice(info(), NOW));
    expect(result.current.date).toBe('2026-12-12');
    await act(async () => result.current.setChoice('yesterday'));
    expect(result.current.date).toBe('2026-12-11');
    await act(async () => { result.current.setChoice('other'); result.current.setText('13/12/2026'); });
    expect(result.current.ok).toBe(false);
    await act(async () => result.current.setText('12/12/2026'));
    expect(result.current.ok).toBe(true);
  });
});
