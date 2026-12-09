// Resúmenes de una cuenta: el primero, el siguiente, el anterior, los que faltan hasta una fecha y
// cómo se vuelven a fechar. La función los usa para crearlos y corregirlos; los casos de
// shared-cases prueban nextStatement. Los imports llevan la extensión porque Deno también carga
// este archivo.
import { addDays, addMonths, daysBetween, lastOccurrence, nextOccurrence, type AnyDateRule, type LocalDate } from './dateRule.ts';
import { DomainError } from './errors.ts';

export type StatementDates = { closesOn: LocalDate; dueOn: LocalDate };
/** Un resumen en su período (`seq`, el número del período). */
export type PlacedStatement = StatementDates & { seq: number };
/** Un resumen guardado. */
export type SavedStatement = PlacedStatement & { id: string; confirmed: boolean };

/** Más lejos que esto, la fecha no tiene sentido para un consumo. */
const MAX_NEW = 240;

/** El vencimiento del primer resumen: el primero después del cierre; a mano, 10 días después. */
export function firstDue(due: AnyDateRule, closesOn: LocalDate): LocalDate {
  return due.kind === 'manual' ? addDays(closesOn, 10) : nextOccurrence(due, closesOn);
}

/**
 * El que sigue a otro. Con regla, el cierre es el primero al menos 15 días después (como los
 * períodos); a mano, un mes después. El vencimiento es el primero posterior al cierre; a mano, un
 * mes después del anterior, o a la misma distancia si así quedara antes del cierre.
 */
export function nextStatement(closing: AnyDateRule, due: AnyDateRule, lastClosesOn: LocalDate, lastDueOn: LocalDate): StatementDates {
  const closesOn = closing.kind === 'manual' ? addMonths(lastClosesOn, 1) : nextOccurrence(closing, addDays(lastClosesOn, 14));
  const dueOn = due.kind === 'manual' ? addMonths(lastDueOn, 1) : nextOccurrence(due, closesOn);
  return { closesOn, dueOn: dueOn > closesOn ? dueOn : addDays(closesOn, daysBetween(lastClosesOn, lastDueOn)) };
}

/** El anterior a otro: la inversa de nextStatement. */
export function previousStatement(closing: AnyDateRule, due: AnyDateRule, nextClosesOn: LocalDate, nextDueOn: LocalDate): StatementDates {
  const closesOn = closing.kind === 'manual' ? addMonths(nextClosesOn, -1) : lastOccurrence(closing, addDays(nextClosesOn, -15));
  const dueOn = due.kind === 'manual' ? addMonths(nextDueOn, -1) : nextOccurrence(due, closesOn);
  return { closesOn, dueOn: dueOn > closesOn ? dueOn : addDays(closesOn, daysBetween(nextClosesOn, nextDueOn)) };
}

/**
 * Los que faltan, en el orden en que se crean, para que exista el primero que cierra `date` o
 * después: hacia adelante desde el último y hacia atrás desde el primero, si el anterior todavía
 * alcanza esa fecha. Uno por período, en el número siguiente (o anterior) al de su vecino.
 */
export function statementsToDate(
  closing: AnyDateRule, due: AnyDateRule, edges: { first: PlacedStatement; last: PlacedStatement }, date: LocalDate,
): PlacedStatement[] {
  const created: PlacedStatement[] = [];
  let { first, last } = edges;
  for (;;) {
    let next: PlacedStatement | null = null;
    if (last.closesOn < date) {
      next = last = { seq: last.seq + 1, ...nextStatement(closing, due, last.closesOn, last.dueOn) };
    } else {
      const before = previousStatement(closing, due, first.closesOn, first.dueOn);
      if (before.closesOn >= date) next = first = { seq: first.seq - 1, ...before };
    }
    if (!next) return created;
    if (created.length === MAX_NEW) throw new DomainError('rule', { reason: 'date_too_far' });
    created.push(next);
  }
}

/**
 * Los que faltan, en el orden en que se crean, para que exista el del período número `seq`: hacia
 * adelante desde el último o hacia atrás desde el primero. Es lo que usa cada cuota de una compra:
 * va en el resumen del período del primero más k, no en el de la fecha más k meses.
 */
export function statementsToSeq(
  closing: AnyDateRule, due: AnyDateRule, edges: { first: PlacedStatement; last: PlacedStatement }, seq: number,
): PlacedStatement[] {
  const created: PlacedStatement[] = [];
  let { first, last } = edges;
  while (last.seq < seq || first.seq > seq) {
    if (created.length === MAX_NEW) throw new DomainError('rule', { reason: 'date_too_far' });
    const next: PlacedStatement = last.seq < seq
      ? (last = { seq: last.seq + 1, ...nextStatement(closing, due, last.closesOn, last.dueOn) })
      : (first = { seq: first.seq - 1, ...previousStatement(closing, due, first.closesOn, first.dueOn) });
    created.push(next);
  }
  return created;
}

/**
 * Los estimados que todavía no cerraron y vienen después del último confirmado, con las reglas de
 * ahora: cada uno sigue al anterior, sin cambiar de período. El primero sin anterior cierra en la
 * próxima fecha de la regla (a mano, conserva la suya). Devuelve solo los que cambian.
 */
export function redateStatements(
  closing: AnyDateRule, due: AnyDateRule, today: LocalDate, statements: SavedStatement[],
): (StatementDates & { id: string })[] {
  const sorted = [...statements].sort((a, b) => a.seq - b.seq);
  const lastConfirmed = Math.max(-Infinity, ...sorted.filter((s) => s.confirmed).map((s) => s.seq));
  const changes: (StatementDates & { id: string })[] = [];
  sorted.forEach((s, i) => {
    if (s.confirmed || s.closesOn <= today || s.seq <= lastConfirmed) return;
    const previous = sorted[i - 1];
    let dates: StatementDates;
    if (previous) {
      dates = nextStatement(closing, due, previous.closesOn, previous.dueOn);
    } else {
      const closesOn = closing.kind === 'manual' ? s.closesOn : nextOccurrence(closing, today);
      dates = { closesOn, dueOn: firstDue(due, closesOn) };
    }
    if (dates.closesOn === s.closesOn && dates.dueOn === s.dueOn) return;
    sorted[i] = { ...s, ...dates };
    changes.push({ id: s.id, ...dates });
  });
  return changes;
}
