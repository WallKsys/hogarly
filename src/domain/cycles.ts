// Períodos del hogar. Se crean a demanda: cada uno empieza donde termina el anterior y dura al
// menos 15 días (con una regla estable es su largo natural; tras cambiarla, resuelve el empalme).
// La función los usa para crear y volver a fechar; la app, para la previa. Los imports llevan la
// extensión porque Deno también carga este archivo.
import { addDays, lastOccurrence, nextOccurrence, nextPeriod, type DateRule, type LocalDate } from './dateRule.ts';
import { DomainError } from './errors.ts';

/** `seq` es consecutivo; negativo hacia atrás. `endsOn` inclusive. */
export type Cycle = { seq: number; startsOn: LocalDate; endsOn: LocalDate };

/** Los períodos guardados de los extremos. */
export type Edges = { first: Cycle; last: Cycle };

/** Más lejos que esto, la fecha o el orden no tienen sentido para un gasto. */
const MAX_NEW = 240;

const tooFar = () => new DomainError('rule', { reason: 'date_too_far' });

/** El primer período de un hogar: el de la regla que contiene `date`. */
export function firstCycle(rule: DateRule, date: LocalDate): Cycle {
  const startsOn = lastOccurrence(rule, date);
  return { seq: 0, startsOn, endsOn: addDays(nextOccurrence(rule, startsOn), -1) };
}

export function cycleAfter(rule: DateRule, last: Cycle): Cycle {
  return { seq: last.seq + 1, ...nextPeriod(rule, last.endsOn) };
}

export function cycleBefore(rule: DateRule, first: Cycle): Cycle {
  const endsOn = addDays(first.startsOn, -1);
  return { seq: first.seq - 1, startsOn: lastOccurrence(rule, addDays(endsOn, -14)), endsOn };
}

/** Los futuros con la regla nueva: mismo `seq`, en orden, empalmando desde el actual. */
export function redateFuture(rule: DateRule, current: Cycle, future: Cycle[]): Cycle[] {
  let previous = current;
  return [...future].sort((a, b) => a.seq - b.seq).map(({ seq }) => {
    previous = { seq, ...nextPeriod(rule, previous.endsOn) };
    return previous;
  });
}

/** Los períodos que faltan para llegar a `date`, en el orden en que se crean. */
export function cyclesToDate(rule: DateRule, edges: Edges | null, date: LocalDate): Cycle[] {
  const created: Cycle[] = edges ? [] : [firstCycle(rule, date)];
  let { first, last } = edges ?? { first: created[0]!, last: created[0]! };
  let added = 0;
  while (date > last.endsOn || date < first.startsOn) {
    if (++added > MAX_NEW) throw tooFar();
    if (date > last.endsOn) created.push((last = cycleAfter(rule, last)));
    else created.push((first = cycleBefore(rule, first)));
  }
  return created;
}

/** Los períodos que faltan para llegar al número `seq`, en el orden en que se crean. */
export function cyclesToSeq(rule: DateRule, edges: Edges, seq: number): Cycle[] {
  if (seq - edges.last.seq > MAX_NEW || edges.first.seq - seq > MAX_NEW) throw tooFar();
  const created: Cycle[] = [];
  let { first, last } = edges;
  while (seq > last.seq) created.push((last = cycleAfter(rule, last)));
  while (seq < first.seq) created.push((first = cycleBefore(rule, first)));
  return created;
}
