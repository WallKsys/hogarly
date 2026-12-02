// Mismas reglas que private.resolve_date_rule y compañía. Los casos de shared-cases
// prueban las dos versiones. Todo en UTC: una fecha local no tiene hora.
export type DateRule =
  | { kind: 'day_of_month'; day: number }
  | { kind: 'week_of_month'; week: '1' | '2' | '3' | '4' | 'last'; weekday: 1 | 2 | 3 | 4 | 5 | 6 | 7 };

/** Las fechas se cargan de a una. Solo para cierres y vencimientos. */
export type ManualRule = { kind: 'manual' };
export type AnyDateRule = DateRule | ManualRule;

/** 'YYYY-MM-DD' */
export type LocalDate = string;

const DAY_MS = 86_400_000;

const toMs = (date: LocalDate) => Date.parse(`${date}T00:00:00Z`);
const toLocalDate = (ms: number): LocalDate => new Date(ms).toISOString().slice(0, 10);

/** Primer día del mes de `date`, corrido `offset` meses. */
function monthStart(date: LocalDate, offset = 0): number {
  const d = new Date(toMs(date));
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + offset, 1);
}

export function resolveDateRule(rule: DateRule, inMonthOf: LocalDate): LocalDate {
  const first = monthStart(inMonthOf);
  const last = monthStart(inMonthOf, 1) - DAY_MS;
  if (rule.kind === 'day_of_month') {
    return toLocalDate(Math.min(first + (rule.day - 1) * DAY_MS, last));
  }
  const base = rule.week === 'last' ? last - 6 * DAY_MS : first + (Number(rule.week) - 1) * 7 * DAY_MS;
  const daysAhead = (rule.weekday - new Date(base).getUTCDay() + 7) % 7;
  return toLocalDate(base + daysAhead * DAY_MS);
}

export function nextOccurrence(rule: DateRule, after: LocalDate): LocalDate {
  const sameMonth = resolveDateRule(rule, after);
  return sameMonth > after ? sameMonth : resolveDateRule(rule, toLocalDate(monthStart(after, 1)));
}

export function lastOccurrence(rule: DateRule, onOrBefore: LocalDate): LocalDate {
  const sameMonth = resolveDateRule(rule, onOrBefore);
  return sameMonth <= onOrBefore ? sameMonth : resolveDateRule(rule, toLocalDate(monthStart(onOrBefore, -1)));
}

export function todayIn(timeZone: string, now: Date = new Date()): LocalDate {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(now);
  const part = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  return `${part('year')}-${part('month')}-${part('day')}`;
}

export function addDays(date: LocalDate, days: number): LocalDate {
  return toLocalDate(toMs(date) + days * DAY_MS);
}

/** Como private.add_cycle: empieza donde termina el anterior y dura al menos 15 días. */
export function nextPeriod(rule: DateRule, currentEndsOn: LocalDate): { startsOn: LocalDate; endsOn: LocalDate } {
  const startsOn = addDays(currentEndsOn, 1);
  return { startsOn, endsOn: addDays(nextOccurrence(rule, addDays(startsOn, 14)), -1) };
}

/** 'DD/MM/AAAA'. `null` si no es una fecha que exista. */
export function parseDate(text: string): LocalDate | null {
  const match = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(text.trim());
  if (!match) return null;
  const [day, month, year] = match.slice(1).map(Number) as [number, number, number];
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCMonth() === month - 1 && date.getUTCDate() === day ? toLocalDate(date.getTime()) : null;
}

/** Un mes después; si ese día no existe, el último del mes. Como `+ interval '1 month'`. */
export function addMonth(date: LocalDate): LocalDate {
  const day = Number(date.slice(8));
  return toLocalDate(Math.min(monthStart(date, 1) + (day - 1) * DAY_MS, monthStart(date, 2) - DAY_MS));
}

export function daysBetween(from: LocalDate, to: LocalDate): number {
  return (toMs(to) - toMs(from)) / DAY_MS;
}
