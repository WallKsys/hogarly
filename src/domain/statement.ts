// Misma cuenta que private.next_statement. Los casos de shared-cases prueban las dos.
import { addDays, addMonth, daysBetween, nextOccurrence, type AnyDateRule, type LocalDate } from '@/domain/dateRule';

export type StatementDates = { closesOn: LocalDate; dueOn: LocalDate };

export function nextStatement(closing: AnyDateRule, due: AnyDateRule, lastClosesOn: LocalDate, lastDueOn: LocalDate): StatementDates {
  const closesOn = closing.kind === 'manual' ? addMonth(lastClosesOn) : nextOccurrence(closing, addDays(lastClosesOn, 14));
  const dueOn = due.kind === 'manual' ? addMonth(lastDueOn) : nextOccurrence(due, closesOn);
  return { closesOn, dueOn: dueOn > closesOn ? dueOn : addDays(closesOn, daysBetween(lastClosesOn, lastDueOn)) };
}
