// Los casos compartidos de nextStatement y lo que probaban de los resúmenes las funciones SQL
// (150_statements y 140_payment_methods), con los mismos valores.
import cases from '../../shared-cases/statements.json';
import { addDays, type AnyDateRule, type DateRule } from '@/domain/dateRule';
import {
  firstDue, nextStatement, previousStatement, redateStatements, statementsToDate, statementsToSeq,
  type PlacedStatement, type SavedStatement,
} from '@/domain/statement';

test.each(cases)('$name', ({ closing, due, lastClosesOn, lastDueOn, closesOn, dueOn }) =>
  expect(nextStatement(closing as AnyDateRule, due as AnyDateRule, lastClosesOn, lastDueOn)).toEqual({ closesOn, dueOn }));

const day = (d: number): DateRule => ({ kind: 'day_of_month', day: d });
const manual: AnyDateRule = { kind: 'manual' };
const tooFar = expect.objectContaining({ key: 'rule', data: { reason: 'date_too_far' } });

describe('firstDue', () => {
  test('con regla, el primero después del cierre', () => expect(firstDue(day(5), '2026-12-20')).toBe('2027-01-05'));
  test('a mano, se estima a 10 días', () => expect(firstDue(manual, '2026-12-20')).toBe('2026-12-30'));
});

describe('previousStatement, la inversa de nextStatement', () => {
  test('cierre el 20 y vencimiento el 5', () =>
    expect(previousStatement(day(20), day(5), '2027-01-20', '2027-02-05')).toEqual({ closesOn: '2026-12-20', dueOn: '2027-01-05' }));
  test('a mano, un mes antes (el 31 pasa a 28 en febrero)', () =>
    expect(previousStatement(manual, manual, '2027-03-31', '2027-04-12')).toEqual({ closesOn: '2027-02-28', dueOn: '2027-03-12' }));
  test('primer jueves: al menos 15 días antes', () =>
    expect(previousStatement({ kind: 'week_of_month', week: '1', weekday: 4 }, day(13), '2027-01-07', '2027-01-13'))
      .toEqual({ closesOn: '2026-12-03', dueOn: '2026-12-13' }));
  test('un vencimiento a mano que quedaría antes del cierre mantiene la distancia', () =>
    expect(previousStatement(day(28), manual, '2027-03-28', '2027-03-29')).toEqual({ closesOn: '2027-02-28', dueOn: '2027-03-01' }));
});

describe('statementsToDate (lo que creaba private.ensure_statement)', () => {
  const first: PlacedStatement = { seq: 0, closesOn: '2026-12-20', dueOn: '2027-01-05' };
  const edges = { first, last: first };
  const plan = (date: string) => statementsToDate(day(20), day(5), edges, date);

  test('el día del cierre entra en ese', () => expect(plan('2026-12-20')).toEqual([]));
  test('el día anterior también', () => expect(plan('2026-12-19')).toEqual([]));
  test('el día siguiente va al próximo, que cierra un mes después en el período siguiente', () =>
    expect(plan('2026-12-21')).toEqual([{ seq: 1, closesOn: '2027-01-20', dueOn: '2027-02-05' }]));

  test('varios meses hacia adelante y hacia atrás: uno por período, en orden, todos el 20', () => {
    const ahead = plan('2027-05-20');
    const all = [...statementsToDate(day(20), day(5), { first, last: ahead.at(-1)! }, '2026-08-20'), first, ...ahead]
      .sort((a, b) => a.seq - b.seq);
    expect(all).toHaveLength(10);
    expect(all.map((s) => s.seq)).toEqual([-4, -3, -2, -1, 0, 1, 2, 3, 4, 5]);
    expect(all.every((s) => s.closesOn.endsWith('-20') && s.dueOn > s.closesOn)).toBe(true);
    expect(all.slice(1).every((s, i) => s.closesOn > all[i]!.closesOn)).toBe(true);
    expect(all[0]).toEqual({ seq: -4, closesOn: '2026-08-20', dueOn: '2026-09-05' });
  });

  test('a mano también se estima el siguiente, un mes después', () => {
    const own: PlacedStatement = { seq: 0, closesOn: '2026-12-08', dueOn: '2026-12-18' };
    expect(statementsToDate(manual, manual, { first: own, last: own }, '2026-12-23'))
      .toEqual([{ seq: 1, closesOn: '2027-01-08', dueOn: '2027-01-18' }]);
  });

  test('más de 240 resúmenes de distancia es date_too_far', () =>
    expect(() => plan(addDays('2026-12-20', 250 * 31))).toThrow(tooFar));
});

describe('redateStatements (lo que hacía private.redate_statements)', () => {
  const today = '2026-12-17';
  const s = (id: string, seq: number, closesOn: string, dueOn: string, confirmed = false): SavedStatement =>
    ({ id, seq, closesOn, dueOn, confirmed });

  test('al cambiar el cierre, el estimado sigue al confirmado y no cambia de período', () => {
    const saved = [s('c', 0, '2026-12-20', '2027-01-05', true), s('e', 1, '2027-01-19', '2027-02-03')];
    expect(redateStatements(day(12), day(5), today, saved)).toEqual([{ id: 'e', closesOn: '2027-01-12', dueOn: '2027-02-05' }]);
  });

  test('con la regla estable, corregir uno no mueve el siguiente', () => {
    const saved = [s('a', 0, '2026-12-20', '2027-01-05', true), s('b', 1, '2027-01-17', '2027-02-05', true), s('c', 2, '2027-02-20', '2027-03-05')];
    expect(redateStatements(day(20), day(5), today, saved)).toEqual([]);
  });

  test('a mano, el siguiente se vuelve a estimar un mes después del corregido', () => {
    const saved = [s('a', 0, '2026-12-24', '2027-01-03', true), s('b', 1, '2027-01-22', '2027-02-01')];
    expect(redateStatements(manual, manual, today, saved)).toEqual([{ id: 'b', closesOn: '2027-01-24', dueOn: '2027-02-03' }]);
  });

  test('lo que ya cerró, lo confirmado y lo anterior a un confirmado no se toca', () => {
    const saved = [
      s('closed', 0, '2026-12-10', '2026-12-28'),
      s('before', 1, '2027-01-11', '2027-01-30'),
      s('confirmed', 2, '2027-02-11', '2027-02-28', true),
      s('after', 3, '2027-03-11', '2027-03-30'),
    ];
    expect(redateStatements(day(15), day(2), today, saved)).toEqual([{ id: 'after', closesOn: '2027-03-15', dueOn: '2027-04-02' }]);
  });

  test('sin anterior, el primero cierra en la próxima fecha de la regla', () => {
    const saved = [s('a', 0, '2026-12-20', '2027-01-05'), s('b', 1, '2027-01-20', '2027-02-05')];
    expect(redateStatements(day(28), day(10), today, saved)).toEqual([
      { id: 'a', closesOn: '2026-12-28', dueOn: '2027-01-10' },
      { id: 'b', closesOn: '2027-01-28', dueOn: '2027-02-10' },
    ]);
  });

  test('sin anterior y a mano, el primero conserva su cierre y estima el vencimiento', () => {
    const saved = [s('a', 0, '2026-12-20', '2027-01-05')];
    expect(redateStatements(manual, manual, today, saved)).toEqual([{ id: 'a', closesOn: '2026-12-20', dueOn: '2026-12-30' }]);
  });
});

describe('statementsToSeq (el resumen de cada cuota, por orden y no por fecha)', () => {
  const first: PlacedStatement = { seq: 5, closesOn: '2027-01-20', dueOn: '2027-02-05' };
  const edges = { first, last: first };

  test('uno que ya existe no crea nada', () => expect(statementsToSeq(day(20), day(5), edges, 5)).toEqual([]));
  test('hacia adelante, uno por período en orden', () =>
    expect(statementsToSeq(day(20), day(5), edges, 8)).toEqual([
      { seq: 6, closesOn: '2027-02-20', dueOn: '2027-03-05' },
      { seq: 7, closesOn: '2027-03-20', dueOn: '2027-04-05' },
      { seq: 8, closesOn: '2027-04-20', dueOn: '2027-05-05' },
    ]));
  test('hacia atrás', () =>
    expect(statementsToSeq(day(20), day(5), edges, 3)).toEqual([
      { seq: 4, closesOn: '2026-12-20', dueOn: '2027-01-05' },
      { seq: 3, closesOn: '2026-11-20', dueOn: '2026-12-05' },
    ]));
  test('con otro extremo ya creado, solo faltan los del medio', () =>
    expect(statementsToSeq(day(20), day(5), { first, last: { seq: 6, closesOn: '2027-02-20', dueOn: '2027-03-05' } }, 7))
      .toEqual([{ seq: 7, closesOn: '2027-03-20', dueOn: '2027-04-05' }]));
  test('muy lejos es date_too_far', () => expect(() => statementsToSeq(day(20), day(5), edges, 5 + 241)).toThrow(tooFar));
});
