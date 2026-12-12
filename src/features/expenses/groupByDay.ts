import type { LocalDate } from '@/domain/dateRule';
import { es } from '@/i18n/es';
import { formatDate } from '@/i18n/format';

const dayBefore = (date: LocalDate) => {
  const [year, month, day] = date.split('-').map(Number);
  return new Date(Date.UTC(year!, month! - 1, day! - 1)).toISOString().slice(0, 10);
};

/** Lo de cada día junto, en el orden en que viene, con "Hoy", "Ayer" o la fecha de título. */
export function groupByDay<T extends { purchasedOn: LocalDate }>(items: T[], today: LocalDate): { title: string; items: T[] }[] {
  const yesterday = dayBefore(today);
  const title = (date: LocalDate) => (date === today ? es.expenses.today : date === yesterday ? es.expenses.yesterday : formatDate(date));
  const days = [...new Set(items.map((e) => e.purchasedOn))];
  return days.map((day) => ({ title: title(day), items: items.filter((e) => e.purchasedOn === day) }));
}
