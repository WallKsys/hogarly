// Los casos de 20_cycles y 130_period_and_categories (pgTAP), con los mismos valores.
import { cycleAfter, cycleBefore, cyclesToDate, cyclesToSeq, firstCycle, redateFuture, type Cycle } from '@/domain/cycles';
import { addDays, daysBetween, resolveDateRule, type DateRule, type LocalDate } from '@/domain/dateRule';
import { DomainError } from '@/domain/errors';

const firstThursday: DateRule = { kind: 'week_of_month', week: '1', weekday: 4 };
const day = (d: number): DateRule => ({ kind: 'day_of_month', day: d });

/** Un hogar en memoria: los períodos guardados, como los crearía la operación. */
function household(rule: DateRule) {
  const cycles: Cycle[] = [];
  const edges = () => (cycles.length === 0 ? null : {
    first: cycles.reduce((a, b) => (b.seq < a.seq ? b : a)),
    last: cycles.reduce((a, b) => (b.seq > a.seq ? b : a)),
  });
  const home = {
    rule,
    cycles,
    forDate(date: LocalDate): Cycle {
      cycles.push(...cyclesToDate(home.rule, edges(), date));
      return cycles.find((c) => c.startsOn <= date && date <= c.endsOn)!;
    },
    forSeq(seq: number): Cycle {
      cycles.push(...cyclesToSeq(home.rule, edges()!, seq));
      return cycles.find((c) => c.seq === seq)!;
    },
    /** Las cuotas de un gasto: el período de la fecha y los n - 1 siguientes, por orden. */
    installments(date: LocalDate, n: number): Cycle[] {
      const first = home.forDate(date);
      return Array.from({ length: n }, (_, k) => home.forSeq(first.seq + k));
    },
    gaps(): number {
      const sorted = [...cycles].sort((a, b) => a.seq - b.seq);
      return sorted.slice(1).filter((c, i) => c.startsOn !== addDays(sorted[i]!.endsOn, 1)).length;
    },
  };
  return home;
}

const tooFar = expect.objectContaining({ key: 'rule', data: { reason: 'date_too_far' } });

test('18 cuotas con inicio móvil: 18 períodos distintos, sin saltear el del 7 de enero ni dejar huecos', () => {
  const home = household(firstThursday);
  const cuotas = home.installments('2027-01-06', 18);
  expect(new Set(cuotas.map((c) => c.seq)).size).toBe(18);
  expect(cuotas[1]!.startsOn).toBe('2027-01-07');
  expect(home.gaps()).toBe(0);
  for (const c of cuotas) expect(resolveDateRule(firstThursday, c.startsOn)).toBe(c.startsOn);
  const count = home.cycles.length;
  expect(home.installments('2027-01-06', 18)).toEqual(cuotas);
  expect(home.cycles).toHaveLength(count);
});

test('el primer período contiene la fecha y va de un inicio de la regla al siguiente', () => {
  expect(firstCycle(firstThursday, '2027-01-06')).toEqual({ seq: 0, startsOn: '2026-12-03', endsOn: '2027-01-06' });
  expect(firstCycle(day(25), '2026-12-02')).toEqual({ seq: 0, startsOn: '2026-11-25', endsOn: '2026-12-24' });
});

test('un gasto viejo crea períodos hacia atrás, sin huecos', () => {
  const home = household(firstThursday);
  home.installments('2027-01-06', 18);
  const old = home.forDate('2025-03-15');
  expect(old.seq).toBeLessThan(0);
  expect(old.startsOn <= '2025-03-15' && '2025-03-15' <= old.endsOn).toBe(true);
  expect(home.gaps()).toBe(0);
});

test('día 31 pasa bien por febrero', () => {
  const home = household(day(31));
  home.installments('2026-12-31', 24);
  expect(home.gaps()).toBe(0);
  expect(home.cycles.map((c) => c.startsOn)).toEqual(expect.arrayContaining(['2027-02-28', '2027-03-31']));
});

test('al cambiar la regla, el siguiente empalma sin huecos', () => {
  const home = household(day(25));
  home.forDate('2026-12-02');
  home.rule = day(10);
  home.installments('2026-12-02', 6);
  expect(home.gaps()).toBe(0);
  expect(home.cycles.find((c) => c.seq === 1)).toEqual({ seq: 1, startsOn: '2026-12-25', endsOn: '2027-01-09' });
});

test('cycleAfter y cycleBefore son los vecinos de un período', () => {
  const current: Cycle = { seq: 0, startsOn: '2026-11-25', endsOn: '2026-12-24' };
  expect(cycleAfter(day(25), current)).toEqual({ seq: 1, startsOn: '2026-12-25', endsOn: '2027-01-24' });
  expect(cycleBefore(day(25), current)).toEqual({ seq: -1, startsOn: '2026-10-25', endsOn: '2026-11-24' });
});

test('una fecha a más de 240 períodos es rule con date_too_far', () => {
  const home = household(day(25));
  home.forDate('2026-12-02');
  expect(() => home.forDate('1900-01-01')).toThrow(DomainError);
  expect(() => home.forDate('1900-01-01')).toThrow(tooFar);
  expect(() => home.forDate('2200-01-01')).toThrow(tooFar);
  expect(() => home.forSeq(241)).toThrow(tooFar);
  expect(() => home.forSeq(-241)).toThrow(tooFar);
  expect(home.cycles).toHaveLength(1);
});

test('hasta 240 períodos de distancia, sí', () => {
  const home = household(day(25));
  home.forDate('2026-12-02');
  expect(home.forSeq(240).seq).toBe(240);
  expect(home.forSeq(-240).seq).toBe(-240);
  expect(home.gaps()).toBe(0);
});

describe('cambiar la regla del período (130_period_and_categories)', () => {
  // Hoy 2026-12-02 con la regla del 25: un pasado, el actual y dos futuros.
  const past: Cycle = { seq: -1, startsOn: '2026-10-13', endsOn: '2026-11-11' };
  const current: Cycle = { seq: 0, startsOn: '2026-11-12', endsOn: '2026-12-11' };
  const future: Cycle[] = [
    { seq: 2, startsOn: '2027-01-12', endsOn: '2027-02-11' },
    { seq: 1, startsOn: '2026-12-12', endsOn: '2027-01-11' },
  ];
  const redated = redateFuture(firstThursday, current, future);

  test('los futuros conservan su orden y quedan sin huecos ni cruces, empalmando con el actual', () => {
    expect(redated.map((c) => c.seq)).toEqual([1, 2]);
    expect(redated[0]!.startsOn).toBe(addDays(current.endsOn, 1));
    expect(redated[1]!.startsOn).toBe(addDays(redated[0]!.endsOn, 1));
    expect(past.endsOn).toBe(addDays(current.startsOn, -1));
  });

  test('el de empalme dura entre 15 y 49 días, y el siguiente ya empieza un primer jueves', () => {
    expect(redated[0]).toEqual({ seq: 1, startsOn: '2026-12-12', endsOn: '2027-01-06' });
    expect(redated[1]).toEqual({ seq: 2, startsOn: '2027-01-07', endsOn: '2027-02-03' });
  });

  test('sin futuros no hay nada que mover', () => expect(redateFuture(day(5), current, [])).toEqual([]));
});

test('con cualquier regla y cualquier fin, el período siguiente dura entre 15 y 49 días', () => {
  const rules: DateRule[] = [
    ...Array.from({ length: 31 }, (_, i) => day(i + 1)),
    ...(['1', '2', '3', '4', 'last'] as const).flatMap((week) =>
      ([1, 2, 3, 4, 5, 6, 7] as const).map((weekday) => ({ kind: 'week_of_month' as const, week, weekday }))),
  ];
  for (const rule of rules) {
    for (let d = 0; d < 400; d += 3) {
      const next = cycleAfter(rule, { seq: 0, startsOn: '2026-01-01', endsOn: addDays('2026-01-01', d) });
      const length = daysBetween(next.startsOn, next.endsOn) + 1;
      expect(length).toBeGreaterThanOrEqual(15);
      expect(length).toBeLessThanOrEqual(49);
    }
  }
});
