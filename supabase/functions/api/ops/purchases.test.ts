// Compras: crear, editar, borrar y mover de resumen. Lo que se mira se lee como esa persona, por las
// políticas. Los medios y sus resúmenes se arman con SQL como dueño: lo que se prueba es la operación.
import { addDays, todayIn } from '@/domain/dateRule.ts';
import type { Ctx } from '../db.ts';
import { toFailure } from '../errors.ts';
import { ANA, asMember, asOwner, BETO, CARO, NOBODY, seedHome } from '../test/harness.ts';
import { parseCall, runCall } from './index.ts';

const NOW = new Date();
const TZ = 'America/Argentina/Buenos_Aires';
const TODAY = todayIn(TZ, NOW);
const HH = '10000000-0000-0000-0000-000000000000';
const [ANA_M, BETO_M, CARO_M, ABUELA_M, FONDO_M] = ['1a', '1b', '1c', '1d', '1e'].map((p) => `${p}000000-0000-0000-0000-000000000000`);
const COMIDA = 'ca000000-0000-0000-0000-000000000000';
const AJENA = 'cb000000-0000-0000-0000-000000000000';
const CASH = 'd1000000-0000-0000-0000-000000000000'; // sin pagador ni cuotas
const DEBIT = 'd2000000-0000-0000-0000-000000000000'; // sin pagador, con cuotas, sin resúmenes
const VISA = 'd3000000-0000-0000-0000-000000000000'; // paga Ana, cuotas, cierre el 20 y vence el 5
const AJENO = 'd9000000-0000-0000-0000-000000000000'; // del otro hogar
const TARJETA = 'e2000000-0000-0000-0000-000000000000'; // adicional de Beto en VISA
const TARJETA_DE_CASH = 'e3000000-0000-0000-0000-000000000000';

beforeEach(async () => {
  await seedHome();
  await asOwner(async (tx) => {
    await tx`insert into public.payment_methods (id, household_id, name, payer_member_id, allows_installments, closing_rule, due_rule) values
      (${CASH}, ${HH}, 'Efectivo', null, false, null, null),
      (${DEBIT}, ${HH}, 'Débito', null, true, null, null),
      (${VISA}, ${HH}, 'Visa Ana', ${ANA_M!}, true, '{"kind":"day_of_month","day":20}', '{"kind":"day_of_month","day":5}'),
      (${AJENO}, '20000000-0000-0000-0000-000000000000', 'Ajeno', null, false, null, null)`;
    await tx`insert into public.payment_cards (id, household_id, payment_method_id, holder_member_id) values
      (${TARJETA}, ${HH}, ${VISA}, ${BETO_M!}), (${TARJETA_DE_CASH}, ${HH}, ${CASH}, ${ANA_M!})`;
    await tx`insert into public.card_statements (household_id, payment_method_id, cycle_id, closes_on, due_on)
             values (${HH}, ${VISA}, 'c0000000-0000-0000-0000-000000000000', current_date + 5, current_date + 15)`;
  });
});

const run = (ctx: Ctx, op: string, input: unknown) => runCall(ctx, parseCall({ op, input }));
const as = <T>(userId: string, work: (ctx: Ctx) => Promise<T>, now = NOW) => asMember(userId, work, { now });
const failure = (promise: Promise<unknown>) => promise.then(
  () => { throw new Error('se esperaba un error'); },
  (e: unknown) => toFailure(e).error,
);
const rule = (reason: string) => ({ key: 'rule', reason });

type Created = { purchaseId: string; version: number; countsIn: { startsOn: string; endsOn: string } };
const purchase = (change: Record<string, unknown> = {}) => ({
  id: crypto.randomUUID(), purchasedOn: TODAY, methodId: CASH, categoryId: COMIDA,
  amount: { kind: 'total', minor: 1000 }, split: { scope: 'common' }, ...change,
});
const create = (ctx: Ctx, change: Record<string, unknown> = {}) => run(ctx, 'createPurchase', purchase(change)) as Promise<Created>;

type Tx = Ctx['tx'];
const rows = (tx: Tx, purchaseId: string) => tx<{
  n: number; amount: string; cycle_seq: number; statement_id: string | null; scope: string; visibility: string; paid_by: string;
  card_id: string | null; shares: { m: string; a: string }[];
}[]>`
  select t.installment_number as n, t.amount_minor::text as amount, c.seq as cycle_seq, t.statement_id, t.scope::text as scope,
         t.visibility::text as visibility, t.paid_by_member_id as paid_by, t.card_id,
         (select coalesce(json_agg(json_build_object('m', s.member_id, 'a', s.amount_minor::text) order by s.member_id), '[]'::json)
            from public.transaction_shares s where s.transaction_id = t.id) as shares
    from public.transactions t join public.billing_cycles c on c.id = t.cycle_id
   where t.purchase_id = ${purchaseId} order by t.installment_number`;
const amounts = (r: { shares: { m: string; a: string }[] }) => Object.fromEntries(r.shares.map((s) => [s.m, Number(s.a)]));

describe('createPurchase: lo básico', () => {
  test('una compra común en efectivo se reparte como el hogar (partes iguales) y el centavo va al de menor id', async () => {
    const [row] = await as(ANA, async (ctx) => rows(ctx.tx, (await create(ctx)).purchaseId));
    expect(row).toMatchObject({ n: 1, amount: '1000', scope: 'common', visibility: 'open', paid_by: ANA_M, statement_id: null });
    expect(amounts(row!)).toEqual({ [ANA_M!]: 334, [BETO_M!]: 333, [CARO_M!]: 333 });
  });

  test('devuelve la versión y el período donde cuenta', async () => {
    const { created, cycle } = await as(ANA, async (ctx) => {
      const created = await create(ctx);
      const [cycle] = await ctx.tx`select starts_on::text as "startsOn", ends_on::text as "endsOn"
                                    from public.billing_cycles where ${TODAY}::date between starts_on and ends_on`;
      return { created, cycle };
    });
    expect(created.countsIn).toEqual(cycle);
    expect(created.version).toBeGreaterThanOrEqual(1);
  });

  test('el concepto se guarda sin espacios de más; vacío queda sin concepto', async () => {
    const got = await as(ANA, async (ctx) => {
      const a = await create(ctx, { concept: '  Heladera ' });
      const b = await create(ctx, { concept: '   ' });
      return ctx.tx`select concept from public.transactions where purchase_id in (${a.purchaseId}, ${b.purchaseId}) order by concept nulls last`;
    });
    expect(got).toEqual([{ concept: 'Heladera' }, { concept: null }]);
  });

  test('quien carga puede ser otro que el que pagó: en efectivo, paidById; si no, quien carga', async () => {
    const [mine, theirs] = await as(BETO, async (ctx) => {
      const a = await create(ctx);
      const b = await create(ctx, { paidById: CARO_M });
      return [(await rows(ctx.tx, a.purchaseId))[0]!.paid_by, (await rows(ctx.tx, b.purchaseId))[0]!.paid_by];
    });
    expect([mine, theirs]).toEqual([BETO_M, CARO_M]);
  });

  test('con un medio que tiene pagador, paga ese; otro pagador es payer_invalid', async () => {
    await as(BETO, async (ctx) => {
      const ok = await create(ctx, { methodId: VISA, cardId: TARJETA });
      expect((await rows(ctx.tx, ok.purchaseId))[0]).toMatchObject({ paid_by: ANA_M, card_id: TARJETA });
      expect(await failure(create(ctx, { methodId: VISA, paidById: CARO_M }))).toEqual(rule('payer_invalid'));
    });
  });

  test('el fondo común puede pagar', async () => {
    const [row] = await as(ANA, async (ctx) => rows(ctx.tx, (await create(ctx, { paidById: FONDO_M })).purchaseId));
    expect(row!.paid_by).toBe(FONDO_M);
  });

  test('sin hogar es no_household', async () => {
    await as(NOBODY, async (ctx) => expect(await failure(create(ctx))).toEqual({ key: 'no_household' }));
  });
});

describe('createPurchase: cuotas y períodos', () => {
  test('100,00 en 3 cuotas con tarjeta: 33,33 + 33,33 + 33,34, un resumen y un período por cuota, en orden', async () => {
    const got = await as(ANA, async (ctx) => {
      const { purchaseId } = await create(ctx, { methodId: VISA, amount: { kind: 'total', minor: 10000 }, installments: { count: 3, first: 1 } });
      const statements = await ctx.tx`select c.seq from public.card_statements s join public.billing_cycles c on c.id = s.cycle_id
                                        where s.payment_method_id = ${VISA} order by c.seq`;
      return { list: await rows(ctx.tx, purchaseId), statements };
    });
    expect(got.list.map((r) => r.amount)).toEqual(['3333', '3333', '3334']);
    expect(got.list.map((r) => r.n)).toEqual([1, 2, 3]);
    expect(got.list.map((r) => r.cycle_seq)).toEqual([0, 1, 2]);
    expect(got.list.every((r) => r.statement_id !== null)).toBe(true);
    expect(got.statements.map((s) => s.seq)).toEqual([0, 1, 2]);
    expect(got.list.map((r) => Object.values(amounts(r)).reduce((a, b) => a + b, 0))).toEqual([3333, 3333, 3334]);
  });

  test('sin resúmenes, la cuota k cae en el período del primero más k', async () => {
    const list = await as(ANA, async (ctx) =>
      rows(ctx.tx, (await create(ctx, { methodId: DEBIT, amount: { kind: 'perInstallment', minor: 500 }, installments: { count: 3, first: 1 } })).purchaseId));
    expect(list.map((r) => r.cycle_seq)).toEqual([0, 1, 2]);
    expect(list.every((r) => r.statement_id === null)).toBe(true);
  });

  test('empezando por la mitad (cuota 2 de 3) solo se cargan la 2 y la 3', async () => {
    const got = await as(ANA, async (ctx) => {
      const { purchaseId } = await create(ctx, { methodId: DEBIT, amount: { kind: 'perInstallment', minor: 500 }, installments: { count: 3, first: 2 } });
      const [p] = await ctx.tx`select first_installment, installment_count from public.purchases where id = ${purchaseId}`;
      return { list: await rows(ctx.tx, purchaseId), p };
    });
    expect(got.list.map((r) => r.n)).toEqual([2, 3]);
    expect(got.list.map((r) => r.cycle_seq)).toEqual([0, 1]);
    expect(got.p).toEqual({ first_installment: 2, installment_count: 3 });
  });

  test('"mover al próximo resumen" desde el principio: la primera cuota cae un resumen después', async () => {
    const list = await as(ANA, async (ctx) =>
      rows(ctx.tx, (await create(ctx, { methodId: VISA, shiftStatement: true, installments: { count: 2, first: 1 } })).purchaseId));
    expect(list.map((r) => r.cycle_seq)).toEqual([1, 2]);
  });

  test('cuotas en un medio que no las permite es installments_not_allowed', async () => {
    await as(ANA, async (ctx) => {
      expect(await failure(create(ctx, { methodId: CASH, installments: { count: 2, first: 1 } }))).toEqual(rule('installments_not_allowed'));
    });
  });
});

describe('createPurchase: reenvío y fecha', () => {
  test('reenviar el mismo id no duplica nada y devuelve lo mismo', async () => {
    const got = await as(ANA, async (ctx) => {
      const input = purchase({ methodId: VISA, installments: { count: 2, first: 1 } });
      const first = await run(ctx, 'createPurchase', input);
      const again = await run(ctx, 'createPurchase', input);
      const [n] = await ctx.tx`select (select count(*) from public.purchases)::int as purchases,
                                      (select count(*) from public.transactions)::int as transactions,
                                      (select count(*) from public.transaction_shares)::int as shares`;
      return { first, again, n };
    });
    expect(got.again).toEqual(got.first);
    expect(got.n).toEqual({ purchases: 1, transactions: 2, shares: 6 });
  });

  test('el id de una compra de otro hogar es already_exists', async () => {
    const id = crypto.randomUUID();
    await asOwner(async (tx) => {
      await tx`insert into public.purchases (id, household_id, payment_method_id, purchased_on, created_by_member_id)
               values (${id}, '20000000-0000-0000-0000-000000000000', ${AJENO}, current_date, '2f000000-0000-0000-0000-000000000000')`;
    });
    await as(ANA, async (ctx) => expect(await failure(create(ctx, { id }))).toEqual({ key: 'already_exists' }));
  });

  test('mañana es future_date', async () => {
    await as(ANA, async (ctx) => expect(await failure(create(ctx, { purchasedOn: addDays(TODAY, 1) }))).toEqual(rule('future_date')));
  });

  test('"hoy" es el de la zona del hogar: a la 01:00 UTC del día siguiente, en Buenos Aires todavía es hoy', async () => {
    const lateInUtc = new Date(`${addDays(TODAY, 1)}T01:00:00Z`); // 22:00 del día de TODAY en Buenos Aires
    await as(ANA, async (ctx) => {
      expect(await failure(create(ctx, { purchasedOn: addDays(TODAY, 1) }))).toEqual(rule('future_date'));
      expect((await create(ctx, { purchasedOn: TODAY })).purchaseId).toBeTruthy();
    }, lateInUtc);
  });
});

describe('createPurchase: personas y datos ajenos', () => {
  test.each([
    ['el fondo común', FONDO_M],
    ['un miembro de otro hogar', '2f000000-0000-0000-0000-000000000000'],
  ])('%s como participante es split_invalid', async (_name, memberId) => {
    await as(ANA, async (ctx) => {
      const split = { scope: 'partial', basis: 'equal', parts: [{ memberId: ANA_M, value: 1 }, { memberId, value: 1 }] };
      expect(await failure(create(ctx, { split }))).toEqual(rule('split_invalid'));
    });
  });

  test('alguien que ya salió es split_invalid, y común no lo cuenta', async () => {
    await asOwner(async (tx) => {
      await tx`update public.household_members set status = 'inactive', left_at = now(), split_weight = 0 where id = ${CARO_M!}`;
    });
    await as(ANA, async (ctx) => {
      const split = { scope: 'partial', basis: 'equal', parts: [{ memberId: CARO_M, value: 1 }] };
      expect(await failure(create(ctx, { split }))).toEqual(rule('split_invalid'));
      const [row] = await rows(ctx.tx, (await create(ctx)).purchaseId);
      expect(Object.keys(amounts(row!))).toEqual([ANA_M, BETO_M]);
    });
  });

  test('un participante repetido es split_invalid', async () => {
    await as(ANA, async (ctx) => {
      const split = { scope: 'partial', basis: 'equal', parts: [{ memberId: ANA_M, value: 1 }, { memberId: ANA_M, value: 1 }] };
      expect(await failure(create(ctx, { split }))).toEqual(rule('split_invalid'));
    });
  });

  test('porcentajes que no suman 100 es split_total', async () => {
    await as(ANA, async (ctx) => {
      const split = { scope: 'partial', basis: 'percentage', parts: [{ memberId: ANA_M, value: 6000 }, { memberId: CARO_M, value: 3000 }] };
      expect(await failure(create(ctx, { split }))).toEqual(rule('split_total'));
    });
  });

  test('65/35 entre dos', async () => {
    const [row] = await as(ANA, async (ctx) => {
      const split = { scope: 'partial', basis: 'percentage', parts: [{ memberId: ANA_M, value: 6500 }, { memberId: CARO_M, value: 3500 }] };
      return rows(ctx.tx, (await create(ctx, { amount: { kind: 'total', minor: 10000 }, split })).purchaseId);
    });
    expect(row).toMatchObject({ scope: 'partial', visibility: 'open' });
    expect(amounts(row!)).toEqual({ [ANA_M!]: 6500, [CARO_M!]: 3500 });
  });

  test.each([
    ['la categoría de otro hogar', { categoryId: AJENA }],
    ['el medio de otro hogar', { methodId: AJENO }],
    ['una tarjeta de otro medio', { methodId: VISA, cardId: TARJETA_DE_CASH }],
    ['una compra que no existe en un medio inexistente', { methodId: crypto.randomUUID() }],
  ])('%s es not_found', async (_name, change) => {
    await as(ANA, async (ctx) => expect(await failure(create(ctx, change))).toEqual({ key: 'not_found' }));
  });

  test('una categoría archivada es archived', async () => {
    await asOwner(async (tx) => { await tx`update public.categories set archived_at = now() where id = ${COMIDA}`; });
    await as(ANA, async (ctx) => expect(await failure(create(ctx))).toEqual(rule('archived')));
  });
});

describe('createPurchase: privacidad', () => {
  const partial = { scope: 'partial', basis: 'equal', parts: [{ memberId: ANA_M, value: 1 }, { memberId: BETO_M, value: 1 }] };

  test('un participante privado vuelve privada toda la compra: quien no participa no la ve', async () => {
    const id = crypto.randomUUID();
    await asMember(ANA, (ctx) => run(ctx, 'createPurchase', purchase({ id, split: partial })), { now: NOW, keep: true });
    const seen = async (user: string) => as(user, async ({ tx }) => (await tx`select visibility::text as v from public.transactions where purchase_id = ${id}`).map((r) => r.v));
    expect(await seen(ANA)).toEqual(['private']);
    expect(await seen(BETO)).toEqual(['private']);
    expect(await seen(CARO)).toEqual([]);
    await as(CARO, async ({ tx }) => {
      expect((await tx`select household_is_open from (select private.household_is_open() as household_is_open) x`)[0]!.household_is_open).toBe(false);
    });
  });

  test('"personal" de Beto cargado por Ana: toda la plata es de Beto, privado, y queda Ana como autora', async () => {
    const got = await as(ANA, async (ctx) => {
      const { purchaseId } = await create(ctx, { split: { scope: 'personal', memberId: BETO_M } });
      return { row: (await rows(ctx.tx, purchaseId))[0]!, by: (await ctx.tx`select created_by_member_id from public.purchases where id = ${purchaseId}`)[0] };
    });
    expect(got.row).toMatchObject({ scope: 'personal', visibility: 'private' });
    expect(amounts(got.row)).toEqual({ [BETO_M!]: 1000 });
    expect(got.by).toEqual({ created_by_member_id: ANA_M });
  });

  test('una compra de solo abiertos queda abierta aunque Beto no participe', async () => {
    const [row] = await as(ANA, async (ctx) =>
      rows(ctx.tx, (await create(ctx, { split: { scope: 'partial', basis: 'equal', parts: [{ memberId: ANA_M, value: 1 }, { memberId: CARO_M, value: 1 }] } })).purchaseId));
    expect(row!.visibility).toBe('open');
  });

  test('la abuela sin usuario puede tener parte', async () => {
    const [row] = await as(ANA, async (ctx) => rows(ctx.tx, (await create(ctx, { split: { scope: 'personal', memberId: ABUELA_M } })).purchaseId));
    expect(amounts(row!)).toEqual({ [ABUELA_M!]: 1000 });
  });
});
