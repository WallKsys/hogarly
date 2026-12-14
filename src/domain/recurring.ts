// Fijos: en qué fecha cae cada uno dentro de un período y en qué períodos corresponde una
// ocurrencia. Puro; los imports llevan la extensión porque Deno también carga este archivo.
import type { Cycle } from './cycles.ts';
import { addDays, nextOccurrence, type DateRule, type LocalDate } from './dateRule.ts';

/** Un año y un día hacia adelante: más lejos, el inicio de un fijo no tiene sentido. */
const MAX_AHEAD_DAYS = 366;

/** Un fijo empieza desde el período en curso en adelante, y no más de un año lejos. */
export const startAllowed = (startsOn: LocalDate, { currentStartsOn, today }: { currentStartsOn: LocalDate; today: LocalDate }): boolean =>
  startsOn >= currentStartsOn && startsOn <= addDays(today, MAX_AHEAD_DAYS);

/** La primera fecha de la regla dentro del período; si no cae ninguna, el último día del período. */
export function occurrenceDate(rule: DateRule, cycle: Cycle): LocalDate {
  const first = nextOccurrence(rule, addDays(cycle.startsOn, -1));
  return first <= cycle.endsOn ? first : cycle.endsOn;
}

/**
 * Los períodos que ya empezaron y en los que el fijo tiene su ocurrencia: con fecha esperada desde
 * `startsOn` y, si lo hay, hasta `endsOn`.
 */
export function periodsDue<C extends Cycle>({ rule, cycles, startsOn, endsOn, today }: {
  rule: DateRule; cycles: C[]; startsOn: LocalDate; endsOn: LocalDate | null; today: LocalDate;
}): { cycle: C; expectedOn: LocalDate }[] {
  return cycles
    .filter((cycle) => cycle.startsOn <= today)
    .map((cycle) => ({ cycle, expectedOn: occurrenceDate(rule, cycle) }))
    .filter(({ expectedOn }) => expectedOn >= startsOn && (endsOn === null || expectedOn <= endsOn));
}
