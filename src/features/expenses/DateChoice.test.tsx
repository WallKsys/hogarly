import { act, fireEvent, renderHook, screen } from '@testing-library/react-native';
import type { LocalDate } from '@/domain/dateRule';
import { DateFields, localToday, useDateChoice } from '@/features/expenses/DateChoice';
import { es } from '@/i18n/es';
import { formatDate } from '@/i18n/format';
import { pick, pickDay } from '@/test/form';
import { renderScreen } from '@/test/renderScreen';
import { fromDate } from '@/ui/calendarDate';
import { Screen } from '@/ui/controls';
import type { HouseholdInfo } from '@/features/expenses/api';

jest.mock('@/lib/supabase', () => ({ supabase: {} }));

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
    await act(async () => result.current.pick('2026-12-13'));
    expect(result.current.ok).toBe(false);
    await act(async () => result.current.pick('2026-12-12'));
    expect(result.current.ok).toBe(true);
  });
});

describe('la fila Fecha y el calendario', () => {
  const chosen = jest.fn();
  function Fields({ initial }: { initial?: LocalDate }) {
    const state = useDateChoice(info(), NOW, initial);
    chosen(state.date);
    return <Screen><DateFields state={state} /></Screen>;
  }
  const row = (value: string) => screen.getByRole('button', { name: `${es.expenses.date}: ${value}` });
  beforeEach(() => jest.clearAllMocks());

  test('"Otra fecha" abre el calendario sin dejar elegir días futuros', async () => {
    await renderScreen(() => <Fields />);
    expect(row(es.expenses.today)).toBeTruthy();
    expect(screen.queryByTestId('calendario')).toBeNull();
    await pick(es.expenses.date, es.expenses.otherDate);
    expect(fromDate(screen.getByTestId('calendario').props.maximumDate)).toBe('2026-12-12');
  });

  test('el día elegido queda en la fila y es el que se guarda', async () => {
    await renderScreen(() => <Fields />);
    await pickDay('2026-11-10');
    expect(screen.queryByTestId('calendario')).toBeNull();
    expect(row(formatDate('2026-11-10'))).toBeTruthy();
    expect(chosen).toHaveBeenLastCalledWith('2026-11-10');
    expect(screen.getByText(es.expenses.pastPeriod)).toBeTruthy();
  });

  test('cerrar el calendario sin elegir deja la fecha como estaba', async () => {
    await renderScreen(() => <Fields />);
    await pick(es.expenses.date, es.expenses.yesterday);
    await pick(es.expenses.date, es.expenses.otherDate);
    await fireEvent(screen.getByTestId('calendario'), 'dismiss');
    expect(screen.queryByTestId('calendario')).toBeNull();
    expect(row(es.expenses.yesterday)).toBeTruthy();
  });

  test('al editar, una fecha vieja se muestra en la fila', async () => {
    await renderScreen(() => <Fields initial="2026-10-05" />);
    expect(row(formatDate('2026-10-05'))).toBeTruthy();
  });
});
