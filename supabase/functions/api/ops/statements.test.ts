// Lo de 150_statements y 160_prepare_statements que hacían las funciones SQL, ahora como
// operaciones (y ensureStatement, que crea a demanda los resúmenes que falten).
import { addDays, addMonths, nextOccurrence, todayIn, type DateRule } from '@/domain/dateRule.ts';
import { nextStatement } from '@/domain/statement.ts';
import type { Ctx } from '../db.ts';
import { toFailure } from '../errors.ts';
import { ANA, asMember, asOwner, BETO, seedHome, ZOE } from '../test/harness.ts';
import { parseCall, runCall } from './index.ts';
import { ensureStatement } from './statements.ts';

const NOW = new Date();
const TODAY = todayIn('America/Argentina/Buenos_Aires', NOW);
const CARO = '00000000-0000-0000-0000-0000000000c1';
const run = async (ctx: Ctx, op: string, input: unknown) => runCall(ctx, parseCall({ op, input }));
const as = <T>(userId: string, work: (ctx: Ctx) => Promise<T>) => asMember(userId, work, { now: NOW });
const call = (userId: string, op: string, input: unknown) => as(userId, (ctx) => run(ctx, op, input));
const failure = (promise: Promise<unknown>) => promise.then(
  () => { throw new Error('se esperaba un error'); },
  (e: unknown) => toFailure(e).error,
);
const fails = (ctx: Ctx, op: string, input: unknown) => failure(run(ctx, op, input));

const m = (k: string) => `${k}000000-0000-0000-0000-000000000000`;
const [CASA, D1, D2, VISA] = [m('10'), m('d1'), m('d2'), m('da')];
const day = (d: number): DateRule => ({ kind: 'day_of_month', day: d });
/** El primer cierre del 20 desde hoy, como los de 150 (cierres alrededor del 20 más cercano). */
const BASE = nextOccurrence(day(20), TODAY);
const st0 = { closesOn: BASE, dueOn: nextOccurrence(day(5), BASE) };
const st1 = nextStatement(day(20), day(5), st0.closesOn, st0.dueOn);
const st2 = nextStatement(day(20), day(5), st1.closesOn, st1.dueOn);

type Row = { id: string; seq: number; closes: string; due: string; status: string; version: number };
const statements = ({ tx }: Ctx, methodId: string) => tx<Row[]>`
  select s.id, c.seq, s.closes_on::text as closes, s.due_on::text as due, s.status::text as status, s.version
    from public.card_statements s join public.billing_cycles c on c.id = s.cycle_id
   where s.payment_method_id = ${methodId} order by c.seq`;
const statementId = async (ctx: Ctx, methodId: string, seq: number) => (await statements(ctx, methodId)).find((s) => s.seq === seq)!.id;
const notYetDue = async (ctx: Ctx, methodId: string) => (await statements(ctx, methodId)).filter((s) => s.due >= TODAY).length;

beforeEach(async () => {
  await seedHome();
  // Ana administra y no es titular. La cuenta la paga Beto; otra, el fondo a cargo de Caro.
  await asOwner(async (tx) => {
    await tx`update public.household_members set guardian_member_id = ${m('1c')} where id = ${m('1e')}`;
    await tx`insert into public.payment_methods (id, household_id, name, payer_member_id, closing_rule, due_rule) values
      (${D1}, ${CASA}, 'De Beto', ${m('1b')}, ${tx.json(day(20))}, ${tx.json(day(5))}),
      (${D2}, ${CASA}, 'Del fondo', ${m('1e')}, ${tx.json({ kind: 'manual' })}, ${tx.json({ kind: 'manual' })})`;
  });
});

describe('ensureStatement (lo que creaba private.ensure_statement)', () => {
  beforeEach(() => asOwner(async (tx) => {
    await tx`insert into public.card_statements (household_id, payment_method_id, cycle_id, closes_on, due_on) values
      (${CASA}, ${D1}, ${m('c0')}, ${st0.closesOn}, ${st0.dueOn}), (${CASA}, ${D2}, ${m('c0')}, ${addDays(TODAY, 5)}, ${addDays(TODAY, 15)})`;
  }));

  test('el día del cierre y el anterior entran en ese, sin crear otros', async () => {
    const [onDay, before, count] = await as(BETO, async (ctx) => [
      await ensureStatement(ctx, CASA, D1, BASE),
      await ensureStatement(ctx, CASA, D1, addDays(BASE, -1)),
      (await statements(ctx, D1)).length,
    ]);
    const first = await as(BETO, (ctx) => statementId(ctx, D1, 0));
    expect([onDay, before, count]).toEqual([first, first, 1]);
  });

  test('el día siguiente va al próximo, un mes después y en el período siguiente; pedirlo de nuevo da el mismo', async () => {
    await as(BETO, async (ctx) => {
      const next = await ensureStatement(ctx, CASA, D1, addDays(BASE, 1));
      expect(await ensureStatement(ctx, CASA, D1, addDays(BASE, 1))).toBe(next);
      expect((await statements(ctx, D1)).find((s) => s.id === next)).toMatchObject({ seq: 1, closes: st1.closesOn, due: st1.dueOn });
    });
  });

  test('varios meses hacia adelante y hacia atrás: uno por período, en orden, sin saltear, todos el 20', async () => {
    const saved = await as(BETO, async (ctx) => {
      await ensureStatement(ctx, CASA, D1, addMonths(BASE, 5));
      await ensureStatement(ctx, CASA, D1, addMonths(BASE, -4));
      return statements(ctx, D1);
    });
    expect(saved).toHaveLength(10);
    expect(saved.map((s) => s.seq)).toEqual([-4, -3, -2, -1, 0, 1, 2, 3, 4, 5]);
    expect(saved.slice(1).every((s, i) => s.closes > saved[i]!.closes)).toBe(true);
    expect(saved.every((s) => s.closes.endsWith('-20'))).toBe(true);
  });

  test('un medio sin cierre no tiene resúmenes', async () => {
    expect(await as(BETO, (ctx) => failure(ensureStatement(ctx, CASA, VISA, TODAY)))).toEqual({ key: 'rule', reason: 'integrity' });
  });

  test('a mano también se estima el siguiente, un mes después', async () => {
    const last = await as(BETO, async (ctx) => {
      await ensureStatement(ctx, CASA, D2, addDays(TODAY, 20));
      return (await statements(ctx, D2)).at(-1)!.closes;
    });
    expect(last).toBe(addMonths(addDays(TODAY, 5), 1));
  });
});

describe('confirmar y corregir', () => {
  // Tres resúmenes de la cuenta de Beto (en c0, c1 y uno nuevo, c2) y uno del fondo.
  beforeEach(() => asOwner(async (tx) => {
    await tx`insert into public.billing_cycles (id, household_id, seq, starts_on, ends_on)
             values (${m('c2')}, ${CASA}, 2, current_date + 41, current_date + 70)`;
    await tx`insert into public.card_statements (household_id, payment_method_id, cycle_id, closes_on, due_on) values
      (${CASA}, ${D1}, ${m('c0')}, ${st0.closesOn}, ${st0.dueOn}),
      (${CASA}, ${D1}, ${m('c1')}, ${st1.closesOn}, ${st1.dueOn}),
      (${CASA}, ${D1}, ${m('c2')}, ${st2.closesOn}, ${st2.dueOn}),
      (${CASA}, ${D2}, ${m('c0')}, ${addDays(TODAY, 5)}, ${addDays(TODAY, 15)}),
      (${CASA}, ${D2}, ${m('c1')}, ${addMonths(addDays(TODAY, 5), 1)}, ${addMonths(addDays(TODAY, 15), 1)})`;
  }));
  const first = (methodId: string) => as(ANA, async (ctx) => (await statements(ctx, methodId))[0]!.id);

  test('Caro no es titular de la de Beto: no confirma ni corrige; la del fondo a su cargo, sí', async () => {
    const [beto0, fondo0] = [await first(D1), await first(D2)];
    expect(await failure(call(CARO, 'confirmStatement', { id: beto0, version: 1 }))).toEqual({ key: 'no_permission' });
    expect(await failure(call(CARO, 'setStatementDates', { id: beto0, closesOn: TODAY, dueOn: addDays(TODAY, 9), version: 1 })))
      .toEqual({ key: 'no_permission' });
    await expect(call(CARO, 'confirmStatement', { id: fondo0, version: 1 })).resolves.toEqual({ version: 2 });
  });

  test('para otro hogar no existe, igual que uno inexistente', async () => {
    const beto0 = await first(D1);
    expect(await failure(call(ZOE, 'confirmStatement', { id: beto0, version: 1 }))).toEqual({ key: 'not_found' });
    expect(await failure(call(ANA, 'confirmStatement', { id: m('ff'), version: 1 }))).toEqual({ key: 'not_found' });
  });

  test('el titular confirma y corrige; no puede caer sobre el anterior ni el siguiente, y la regla estable no mueve el siguiente', async () => {
    await as(BETO, async (ctx) => {
      const [s0, s1, s2] = (await statements(ctx, D1)) as unknown as [Row, Row, Row];
      expect(await run(ctx, 'confirmStatement', { id: s0.id, version: 1 })).toEqual({ version: 2 });
      const dates = (closesOn: string, dueOn: string) => ({ id: s1.id, closesOn, dueOn, version: 1 });
      expect(await fails(ctx, 'setStatementDates', dates(s0.closes, addDays(s0.closes, 10)))).toEqual({ key: 'rule', reason: 'crossed_statement' });
      expect(await fails(ctx, 'setStatementDates', dates(s2.closes, addDays(s2.closes, 10)))).toEqual({ key: 'rule', reason: 'crossed_statement' });
      expect(await fails(ctx, 'setStatementDates', dates(addDays(s1.closes, 1), addDays(s1.closes, 1)))).toEqual({ key: 'bad_input' });
      expect(await run(ctx, 'setStatementDates', dates(addDays(s1.closes, -3), s1.due))).toEqual({ version: 2 });
      const after = await statements(ctx, D1);
      expect(after.map((s) => s.status)).toEqual(['confirmed', 'confirmed', 'estimated']);
      expect(after[1]!.closes).toMatch(/-17$/);
      expect(after[2]).toEqual(s2);
    });
  });

  test('una administradora corrige la del fondo y la siguiente, a mano, se vuelve a estimar sin cambiar de período', async () => {
    const after = await as(ANA, async (ctx) => {
      const [s0] = await statements(ctx, D2);
      await run(ctx, 'setStatementDates', { id: s0!.id, closesOn: addDays(TODAY, 7), dueOn: addDays(TODAY, 17), version: 1 });
      return statements(ctx, D2);
    });
    expect(after.map((s) => s.seq)).toEqual([0, 1]);
    expect(after[1]).toMatchObject({ closes: addMonths(addDays(TODAY, 7), 1), due: addMonths(addDays(TODAY, 17), 1), status: 'estimated' });
  });

  test('ediciones a la vez: con la versión vieja es stale', async () => {
    await as(BETO, async (ctx) => {
      const [s0] = await statements(ctx, D1);
      await run(ctx, 'setStatementDates', { id: s0!.id, closesOn: addDays(s0!.closes, -1), dueOn: s0!.due, version: 1 });
      expect(await fails(ctx, 'confirmStatement', { id: s0!.id, version: 1 })).toEqual({ key: 'stale' });
      expect(await fails(ctx, 'setStatementDates', { id: s0!.id, closesOn: s0!.closes, dueOn: s0!.due, version: 1 })).toEqual({ key: 'stale' });
    });
  });

  test('volver a fechar los siguientes sube su versión: quien los tenía abiertos recibe stale', async () => {
    await as(ANA, async (ctx) => {
      const [s0, s1] = (await statements(ctx, D2)) as unknown as [Row, Row];
      await run(ctx, 'setStatementDates', { id: s0.id, closesOn: addDays(TODAY, 7), dueOn: addDays(TODAY, 17), version: 1 });
      expect(await fails(ctx, 'confirmStatement', { id: s1.id, version: s1.version })).toEqual({ key: 'stale' });
    });
  });
});

describe('prepareStatements (160_prepare_statements)', () => {
  beforeEach(() => asOwner(async (tx) => {
    await tx`update public.payment_methods set payer_member_id = ${m('1b')} where id = ${D2}`;
    await tx`insert into public.card_statements (household_id, payment_method_id, cycle_id, closes_on, due_on) values
      (${CASA}, ${D1}, ${m('c0')}, ${addDays(TODAY, -100)}, ${addDays(TODAY, -85)}),
      (${CASA}, ${D2}, ${m('c0')}, ${addDays(TODAY, -100)}, ${addDays(TODAY, -85)})`;
  }));

  test('ni quien no es titular ni administra; para otro hogar no existe', async () => {
    expect(await failure(call(CARO, 'prepareStatements', { methodId: D1 }))).toEqual({ key: 'no_permission' });
    expect(await failure(call(ZOE, 'prepareStatements', { methodId: D1 }))).toEqual({ key: 'not_found' });
  });

  test('el titular, con el último ya vencido: deja tres por vencer, de nuevo no crea más y se puede confirmar cualquiera', async () => {
    await as(BETO, async (ctx) => {
      expect(await run(ctx, 'prepareStatements', { methodId: D1 })).toBeNull();
      expect(await notYetDue(ctx, D1)).toBe(3);
      const count = (await statements(ctx, D1)).length;
      await run(ctx, 'prepareStatements', { methodId: D1 });
      expect((await statements(ctx, D1)).length).toBe(count);
      const last = (await statements(ctx, D1)).at(-1)!;
      await expect(run(ctx, 'confirmStatement', { id: last.id, version: last.version })).resolves.toEqual({ version: last.version + 1 });
    });
  });

  test('una administradora, con fechas a mano: también tres', async () => {
    expect(await as(ANA, async (ctx) => {
      await run(ctx, 'prepareStatements', { methodId: D2 });
      return notYetDue(ctx, D2);
    })).toBe(3);
  });

  test('sin cierre no hay resúmenes', async () => {
    expect(await failure(call(ANA, 'prepareStatements', { methodId: VISA }))).toEqual({ key: 'rule', reason: 'integrity' });
  });
});

describe('corregir un cierre mueve los consumos entre ambas fechas', () => {
  const CAT = m('ca');
  const pid = (k: string) => `${k}000000-0000-0000-0000-000000000000`;
  const CLOSE_0 = addDays(TODAY, -5);
  const DUE_0 = addDays(TODAY, 5);

  beforeEach(() => asOwner(async (tx) => {
    await tx`update public.payment_methods set allows_installments = true where id = ${D1}`;
    await tx`insert into public.card_statements (household_id, payment_method_id, cycle_id, closes_on, due_on) values
      (${CASA}, ${D1}, ${m('c0')}, ${CLOSE_0}, ${DUE_0})`;
  }));

  const doCall = (userId: string, op: string, input: unknown) =>
    asMember(userId, (ctx) => run(ctx, op, input), { now: NOW, keep: true });

  const buy = (
    userId: string,
    id: string,
    purchasedOn: string,
    extra: { installments?: { count: number; first: number }; shiftStatement?: boolean; personal?: string } = {},
  ) => doCall(userId, 'createPurchase', {
    id,
    methodId: D1,
    categoryId: CAT,
    purchasedOn,
    amount: { kind: 'total', minor: 3_000 },
    split: extra.personal ? { scope: 'personal', memberId: extra.personal } : { scope: 'common' },
    ...(extra.installments && { installments: extra.installments }),
    ...(extra.shiftStatement && { shiftStatement: true }),
  });

  const placementOf = (purchaseId: string) => asOwner(async (tx) => {
    const [p] = await tx<{ shift: number; version: number }[]>`
      select statement_shift as shift, version from public.purchases where id = ${purchaseId}`;
    const rows = await tx<{ n: number; seq: number; stSeq: number; deleted: boolean }[]>`
      select t.installment_number as n, c.seq, sc.seq as "stSeq", t.deleted_at is not null as deleted
        from public.transactions t
        join public.billing_cycles c on c.id = t.cycle_id
        join public.card_statements s on s.id = t.statement_id
        join public.billing_cycles sc on sc.id = s.cycle_id
       where t.purchase_id = ${purchaseId}
       order by t.installment_number`;
    return { shift: p!.shift, version: p!.version, installments: rows };
  });

  test('adelantar el cierre mueve solo lo comprado entre la fecha nueva y la vieja, con sus cuotas (y crea los resúmenes que falten)', async () => {
    const beforeNew = addDays(CLOSE_0, -3); // queda en seq 0
    const onNew = addDays(CLOSE_0, -2);     // queda en seq 0 (entra el día del cierre)
    const between = addDays(CLOSE_0, -1);   // pasa de seq 0 a seq 1
    const onOld = CLOSE_0;                  // pasa de seq 0 a seq 1
    const afterOld = addDays(CLOSE_0, 1);   // ya estaba en seq 1

    await buy(BETO, pid('b1'), beforeNew);
    await buy(BETO, pid('b2'), onNew);
    await buy(BETO, pid('b3'), between, { installments: { count: 3, first: 1 } });
    await buy(BETO, pid('b4'), onOld);
    await buy(BETO, pid('b5'), afterOld);

    const s0 = await as(BETO, async (ctx) => (await statements(ctx, D1))[0]!);
    await doCall(BETO, 'setStatementDates', { id: s0.id, closesOn: onNew, dueOn: DUE_0, version: s0.version });

    expect((await placementOf(pid('b1'))).installments.map((i) => i.seq)).toEqual([0]);
    expect((await placementOf(pid('b2'))).installments.map((i) => i.seq)).toEqual([0]);
    expect((await placementOf(pid('b3'))).installments.map((i) => [i.n, i.seq, i.stSeq])).toEqual([[1, 1, 1], [2, 2, 2], [3, 3, 3]]);
    expect((await placementOf(pid('b4'))).installments.map((i) => i.seq)).toEqual([1]);
    expect((await placementOf(pid('b5'))).installments.map((i) => i.seq)).toEqual([1]);
  });

  test('atrasar el cierre trae de vuelta los consumos entre la fecha vieja y la nueva, con sus cuotas', async () => {
    const onOld = CLOSE_0;                // ya estaba en seq 0
    const between = addDays(CLOSE_0, 1);  // pasa de seq 1 a seq 0
    const onNew = addDays(CLOSE_0, 2);    // pasa de seq 1 a seq 0
    const afterNew = addDays(CLOSE_0, 3); // queda en seq 1

    await buy(BETO, pid('c1'), onOld);
    await buy(BETO, pid('c2'), between, { installments: { count: 2, first: 1 } });
    await buy(BETO, pid('c3'), onNew);
    await buy(BETO, pid('c4'), afterNew);

    const s0 = await as(BETO, async (ctx) => (await statements(ctx, D1))[0]!);
    await doCall(BETO, 'setStatementDates', { id: s0.id, closesOn: onNew, dueOn: DUE_0, version: s0.version });

    expect((await placementOf(pid('c1'))).installments.map((i) => i.seq)).toEqual([0]);
    expect((await placementOf(pid('c2'))).installments.map((i) => [i.n, i.seq, i.stSeq])).toEqual([[1, 0, 0], [2, 1, 1]]);
    expect((await placementOf(pid('c3'))).installments.map((i) => i.seq)).toEqual([0]);
    expect((await placementOf(pid('c4'))).installments.map((i) => i.seq)).toEqual([1]);
  });

  test('un gasto privado de otro miembro en esa tarjeta también se mueve aunque quien corrige no pueda verlo', async () => {
    const between = addDays(CLOSE_0, -1);
    await buy(BETO, pid('d1'), between, { personal: m('1b'), installments: { count: 2, first: 1 } });

    // Ana administra pero no ve el gasto privado de Beto.
    const s0 = await as(ANA, async (ctx) => (await statements(ctx, D1))[0]!);
    await doCall(ANA, 'setStatementDates', { id: s0.id, closesOn: addDays(CLOSE_0, -2), dueOn: DUE_0, version: s0.version });

    expect((await placementOf(pid('d1'))).installments.map((i) => [i.n, i.seq])).toEqual([[1, 1], [2, 2]]);
  });

  test('después de adelantar el cierre, "Mover al próximo resumen" corre solo un resumen y no dos; y uno ya corrido no salta de nuevo', async () => {
    const between = addDays(CLOSE_0, -1);
    await buy(BETO, pid('e1'), between);
    await buy(BETO, pid('e2'), between, { shiftStatement: true });

    const s0 = await as(BETO, async (ctx) => (await statements(ctx, D1))[0]!);
    await doCall(BETO, 'setStatementDates', { id: s0.id, closesOn: addDays(CLOSE_0, -2), dueOn: DUE_0, version: s0.version });

    // e1 pasó de 0 a 1 (shift 0). Ahora "Mover al próximo resumen" la pasa a 2 (un resumen, no dos).
    const e1Before = await placementOf(pid('e1'));
    expect(e1Before.installments.map((i) => i.seq)).toEqual([1]);
    await doCall(BETO, 'moveToNextStatement', { purchaseId: pid('e1'), version: e1Before.version, shifted: true });
    expect((await placementOf(pid('e1'))).installments.map((i) => i.seq)).toEqual([2]);

    // e2 ya estaba corrida en 1: al adelantar el cierre queda en 1 y pierde el corrimiento (shift = 0).
    const e2After = await placementOf(pid('e2'));
    expect(e2After.shift).toBe(0);
    expect(e2After.installments.map((i) => i.seq)).toEqual([1]);
  });

  test('reintegros entre ambas fechas también se mueven y compras borradas no se tocan', async () => {
    const between = addDays(CLOSE_0, -1);
    await doCall(BETO, 'createRefund', {
      id: pid('f1'), methodId: D1, categoryId: CAT, purchasedOn: between, amount: 500, split: { scope: 'common' },
    });
    const toDelete = await buy(BETO, pid('f2'), between) as { purchaseId: string; version: number };
    await doCall(BETO, 'deletePurchase', { purchaseId: toDelete.purchaseId, version: toDelete.version, scope: 'all', installmentNumber: 1 });
    const deletedBefore = await placementOf(pid('f2'));

    const s0 = await as(BETO, async (ctx) => (await statements(ctx, D1))[0]!);
    await doCall(BETO, 'setStatementDates', { id: s0.id, closesOn: addDays(CLOSE_0, -2), dueOn: DUE_0, version: s0.version });

    expect((await placementOf(pid('f1'))).installments.map((i) => i.seq)).toEqual([1]);
    expect((await placementOf(pid('f2'))).installments.map((i) => i.seq)).toEqual(deletedBefore.installments.map((i) => i.seq));
  });
});
