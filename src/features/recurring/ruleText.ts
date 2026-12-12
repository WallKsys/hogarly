import type { DateRule } from '@/domain/dateRule';
import { es } from '@/i18n/es';

/** La regla de fecha de un fijo en palabras: "Día 10 de cada mes", "Primer lunes del mes". */
export function ruleText(rule: DateRule): string {
  return rule.kind === 'day_of_month'
    ? es.recurring.dayOfMonth(rule.day)
    : es.recurring.weekOfMonth(es.recurring.weeks[rule.week], es.recurring.weekdays[rule.weekday - 1]!);
}
