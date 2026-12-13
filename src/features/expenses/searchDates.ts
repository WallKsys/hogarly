import { addDays, addMonths, type LocalDate } from '@/domain/dateRule';

export type DatePreset = 'all' | 'thisMonth' | 'lastMonth' | 'last3Months' | 'custom';

/** Primer día del mes de `date` (`YYYY-MM-01`). */
export function startOfMonth(date: LocalDate): LocalDate {
  return `${date.slice(0, 7)}-01`;
}

/** Rango de fechas para un atajo de búsqueda. */
export function presetRange(preset: Exclude<DatePreset, 'custom'>, today: LocalDate): { from: LocalDate | null; to: LocalDate | null } {
  if (preset === 'all') return { from: null, to: null };
  if (preset === 'thisMonth') return { from: startOfMonth(today), to: today };
  if (preset === 'lastMonth') {
    const thisMonthStart = startOfMonth(today);
    const prevMonthEnd = addDays(thisMonthStart, -1);
    return { from: startOfMonth(prevMonthEnd), to: prevMonthEnd };
  }
  return { from: addMonths(today, -3), to: today };
}
