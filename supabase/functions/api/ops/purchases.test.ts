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

  test('con pagador y reparto inválidos a la vez, avisa el del pagador', async () => {
    await as(BETO, async (ctx) => {
      const split = { scope: 'personal', memberId: '00000000-0000-4000-8000-000000000000' } as const;
      expect(await failure(create(ctx, { methodId: VISA, paidById: CARO_M, split }))).toEqual(rule('payer_invalid'));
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

  test('un total menor que la cantidad de cuotas es amount_too_small y no escribe nada', async () => {
    await as(ANA, async (ctx) => {
      expect(await failure(create(ctx, { methodId: DEBIT, amount: { kind: 'total', minor: 5 }, installments: { count: 12, first: 1 } })))
        .toEqual(rule('amount_too_small'));
      const [n] = await ctx.tx`select count(*)::int as n from public.purchases`;
      expect(n).toEqual({ n: 0 });
    });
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
               values (${id}, '20000000-0000-0000-0000-000000000000', ${AJENO}, private.household_today('20000000-0000-0000-0000-000000000000'), '2f000000-0000-0000-0000-000000000000')`;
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

describe('createPurchase: cargada sin señal (offline)', () => {
  const archive = () => asOwner(async (tx) => {
    await tx`update public.payment_methods set archived_at = now() where id = ${DEBIT}`;
    await tx`update public.categories set archived_at = now() where id = ${COMIDA}`;
    await tx`update public.payment_cards set archived_at = now() where id = ${TARJETA}`;
  });

  test('con offline se acepta un medio, una categoría o una tarjeta archivados; sin offline, archived', async () => {
    await archive();
    await as(ANA, async (ctx) => {
      expect(await failure(create(ctx, { methodId: DEBIT }))).toEqual(rule('archived'));
      expect(await failure(create(ctx))).toEqual(rule('archived'));
      const ok = await create(ctx, { methodId: DEBIT, offline: true });
      expect((await rows(ctx.tx, ok.purchaseId))[0]).toMatchObject({ n: 1, amount: '1000' });
    });
  });

  test('con offline también se acepta una tarjeta archivada', async () => {
    await asOwner(async (tx) => { await tx`update public.payment_cards set archived_at = now() where id = ${TARJETA}`; });
    await as(ANA, async (ctx) => {
      expect(await failure(create(ctx, { methodId: VISA, cardId: TARJETA }))).toEqual(rule('archived'));
      const ok = await create(ctx, { methodId: VISA, cardId: TARJETA, offline: true });
      expect((await rows(ctx.tx, ok.purchaseId))[0]).toMatchObject({ card_id: TARJETA });
    });
  });

  test.each([
    ['la categoría de otro hogar', { categoryId: AJENA }],
    ['el medio de otro hogar', { methodId: AJENO }],
    ['una tarjeta de otro medio', { methodId: VISA, cardId: TARJETA_DE_CASH }],
    ['un medio inexistente', { methodId: crypto.randomUUID() }],
  ])('con offline, %s sigue siendo not_found', async (_name, change) => {
    await as(ANA, async (ctx) => expect(await failure(create(ctx, { ...change, offline: true }))).toEqual({ key: 'not_found' }));
  });

  test('reenviar el mismo id con offline devuelve lo mismo y deja una sola compra', async () => {
    await archive();
    const input = purchase({ methodId: DEBIT, offline: true });
    await as(ANA, async (ctx) => {
      const first = await run(ctx, 'createPurchase', input) as Created;
      expect(await run(ctx, 'createPurchase', input)).toEqual(first);
      const [count] = await ctx.tx<{ n: number }[]>`select count(*)::int as n from public.purchases where id = ${input.id}`;
      expect(count!.n).toBe(1);
    });
  });

  test('createRefund no acepta offline: el contrato lo rechaza', async () => {
    await as(ANA, async (ctx) => {
      const error = await failure((async () => run(ctx, 'createRefund', { id: crypto.randomUUID(), purchasedOn: TODAY, methodId: CASH, amount: 500,
        categoryId: COMIDA, split: { scope: 'common' }, offline: true }))());
      expect(error).toMatchObject({ key: 'bad_input' });
    });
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

// ---------------------------------------------------------------------------------------------
// Editar, borrar y mover
// ---------------------------------------------------------------------------------------------
const OTRA = 'cc000000-0000-0000-0000-000000000000';
/** Una compra de Ana con tarjeta, en 3 cuotas de 100,00 en total, repartida entre los tres. */
const threeInstallments = (ctx: Ctx, change: Record<string, unknown> = {}) =>
  create(ctx, { methodId: VISA, amount: { kind: 'total', minor: 10000 }, installments: { count: 3, first: 1 }, ...change });
const update = (ctx: Ctx, created: Created, input: Record<string, unknown>) =>
  run(ctx, 'updatePurchase', { purchaseId: created.purchaseId, version: created.version, scope: 'all', installmentNumber: 1, ...input }) as Promise<{ version: number }>;
const remove = (ctx: Ctx, created: Created, input: Record<string, unknown> = {}) =>
  run(ctx, 'deletePurchase', { purchaseId: created.purchaseId, version: created.version, scope: 'all', installmentNumber: 1, ...input });
const state = (tx: Tx, purchaseId: string) => tx<{
  n: number; concept: string | null; category_id: string; amount: string; scope: string; deleted_by: string | null; deleted_at: Date | null;
  updated_by: string | null; seq: number; shares: number;
}[]>`
  select t.installment_number as n, t.concept, t.category_id, t.amount_minor::text as amount, t.scope::text as scope,
         t.deleted_by_member_id as deleted_by, t.deleted_at, t.updated_by_member_id as updated_by, c.seq,
         (select count(*)::int from public.transaction_shares s where s.transaction_id = t.id) as shares
    from public.transactions t join public.billing_cycles c on c.id = t.cycle_id where t.purchase_id = ${purchaseId} order by t.installment_number`;

describe('updatePurchase', () => {
  beforeEach(async () => {
    await asOwner(async (tx) => { await tx`insert into public.categories (id, household_id, name) values (${OTRA}, ${HH}, 'Otra')`; });
  });

  test('"esta" cambia solo esa cuota, y deja quién y cuándo', async () => {
    const got = await as(ANA, async (ctx) => {
      const created = await threeInstallments(ctx);
      const result = await update(ctx, created, { scope: 'this', installmentNumber: 2, changes: { concept: 'Segunda' } });
      return { rows: await state(ctx.tx, created.purchaseId), result, created };
    });
    expect(got.rows.map((r) => r.concept)).toEqual([null, 'Segunda', null]);
    expect(got.rows.map((r) => r.updated_by)).toEqual([null, ANA_M, null]);
    expect(got.result.version).toBeGreaterThan(got.created.version);
  });

  test('la fecha de "todas" mueve cada cuota al período que le toca, con su resumen', async () => {
    const got = await as(ANA, async (ctx) => {
      const created = await threeInstallments(ctx);
      const before = await state(ctx.tx, created.purchaseId);
      const result = await update(ctx, created, { changes: { purchasedOn: addDays(TODAY, -60) } });
      const [purchase] = await ctx.tx<{ on: string }[]>`select purchased_on::text as on from public.purchases where id = ${created.purchaseId}`;
      const dates = await ctx.tx<{ on: string; statement: string | null }[]>`
        select purchased_on::text as on, statement_id as statement from public.transactions where purchase_id = ${created.purchaseId} order by installment_number`;
      return { before, after: await state(ctx.tx, created.purchaseId), purchase, dates, result, created };
    });
    expect(got.purchase!.on).toBe(addDays(TODAY, -60));
    expect(got.dates.every((d) => d.on === addDays(TODAY, -60) && d.statement !== null)).toBe(true);
    // Cada cuota sigue un período después de la anterior, pero desde el resumen de la fecha nueva.
    expect(got.after[0]!.seq).toBeLessThan(got.before[0]!.seq);
    expect(got.after.map((r) => r.seq)).toEqual([got.after[0]!.seq, got.after[0]!.seq + 1, got.after[0]!.seq + 2]);
    expect(got.result.version).toBeGreaterThan(got.created.version);
  });

  test('la fecha en efectivo cambia el período de la compra', async () => {
    const got = await as(ANA, async (ctx) => {
      const created = await create(ctx);
      const [before] = await rows(ctx.tx, created.purchaseId);
      await update(ctx, created, { changes: { purchasedOn: addDays(TODAY, -60) } });
      const [after] = await rows(ctx.tx, created.purchaseId);
      return { before: before!, after: after! };
    });
    expect(got.after.cycle_seq).toBeLessThan(got.before.cycle_seq);
  });

  test('la fecha solo se cambia en todas las cuotas a la vez', async () => {
    await as(ANA, async (ctx) => {
      const created = await threeInstallments(ctx);
      expect(await failure(update(ctx, created, { scope: 'this', installmentNumber: 2, changes: { purchasedOn: addDays(TODAY, -60) } })))
        .toEqual(rule('date_whole_purchase'));
    });
  });

  test('la fecha no puede ser futura', async () => {
    await as(ANA, async (ctx) => {
      const created = await create(ctx);
      expect(await failure(update(ctx, created, { changes: { purchasedOn: addDays(TODAY, 1) } }))).toEqual(rule('future_date'));
    });
  });

  test('"siguientes" incluye la actual: de la 2 en adelante', async () => {
    const rows = await as(ANA, async (ctx) => {
      const created = await threeInstallments(ctx);
      await update(ctx, created, { scope: 'following', installmentNumber: 2, changes: { categoryId: OTRA } });
      return state(ctx.tx, created.purchaseId);
    });
    expect(rows.map((r) => r.category_id === OTRA)).toEqual([false, true, true]);
  });

  test('"todas" con un monto total nuevo: la diferencia de centavos va a la última, y cada reparto suma', async () => {
    const rows = await as(ANA, async (ctx) => {
      const created = await threeInstallments(ctx);
      await update(ctx, created, { changes: { amount: { kind: 'total', minor: 20000 } } });
      const list = await rows_(ctx, created.purchaseId);
      return list;
    });
    expect(rows.map((r) => r.amount)).toEqual(['6666', '6666', '6668']);
    expect(rows.map((r) => Object.values(amounts(r)).reduce((a, b) => a + b, 0))).toEqual([6666, 6666, 6668]);
  });

  test('cambiar solo el monto mantiene el peso de cada uno', async () => {
    const [row] = await as(ANA, async (ctx) => {
      const created = await create(ctx); // 10,00 entre tres: 334 / 333 / 333
      await update(ctx, created, { changes: { amount: { kind: 'total', minor: 3000 } } });
      return rows(ctx.tx, created.purchaseId);
    });
    expect(amounts(row!)).toEqual({ [ANA_M!]: 1002, [BETO_M!]: 999, [CARO_M!]: 999 });
  });

  test('cambiar el reparto recalcula partes, alcance y visibilidad', async () => {
    const [row] = await as(ANA, async (ctx) => {
      const created = await create(ctx);
      await update(ctx, created, { changes: { split: { scope: 'personal', memberId: BETO_M } } });
      return rows(ctx.tx, created.purchaseId);
    });
    expect(row).toMatchObject({ scope: 'personal', visibility: 'private' });
    expect(amounts(row!)).toEqual({ [BETO_M!]: 1000 });
  });

  test('un reparto inválido no cambia nada', async () => {
    await as(ANA, async (ctx) => {
      const created = await create(ctx);
      const split = { scope: 'partial', basis: 'equal', parts: [{ memberId: FONDO_M, value: 1 }] };
      expect(await failure(update(ctx, created, { changes: { split } }))).toEqual(rule('split_invalid'));
    });
  });

  test('con una versión vieja es stale y no cambia nada', async () => {
    await as(ANA, async (ctx) => {
      const created = await threeInstallments(ctx);
      await update(ctx, created, { changes: { concept: 'Uno' } });
      expect(await failure(update(ctx, created, { changes: { concept: 'Dos' } }))).toEqual({ key: 'stale' });
      expect((await state(ctx.tx, created.purchaseId)).map((r) => r.concept)).toEqual(['Uno', 'Uno', 'Uno']);
    });
  });

  test('la categoría de otro hogar es not_found; una archivada, archived', async () => {
    await asOwner(async (tx) => { await tx`update public.categories set archived_at = now() where id = ${OTRA}`; });
    await as(ANA, async (ctx) => {
      const created = await create(ctx);
      expect(await failure(update(ctx, created, { changes: { categoryId: AJENA } }))).toEqual({ key: 'not_found' });
      expect(await failure(update(ctx, created, { changes: { categoryId: OTRA } }))).toEqual(rule('archived'));
    });
  });

  test('una cuota que no existe es not_found', async () => {
    await as(ANA, async (ctx) => {
      const created = await create(ctx);
      expect(await failure(update(ctx, created, { scope: 'this', installmentNumber: 5, changes: { concept: 'x' } }))).toEqual({ key: 'not_found' });
    });
  });

  test('permisos: otro miembro no; un administrador sí en lo común, no en lo personal de otro con usuario', async () => {
    const common = await asMember(BETO, (ctx) => create(ctx), { now: NOW, keep: true });
    const personal = await asMember(BETO, (ctx) => create(ctx, { split: { scope: 'personal', memberId: BETO_M } }), { now: NOW, keep: true });
    await as(CARO, async (ctx) => expect(await failure(update(ctx, common, { changes: { concept: 'x' } }))).toEqual({ key: 'no_permission' }));
    await as(ANA, async (ctx) => {
      await update(ctx, common, { changes: { concept: 'del admin' } });
      expect(await failure(update(ctx, personal, { changes: { concept: 'x' } }))).toEqual({ key: 'not_found' });
    });
    await as(BETO, async (ctx) => { await update(ctx, personal, { changes: { concept: 'mío' } }); });
  });

  test('una compra de otro hogar es not_found', async () => {
    const created = await asMember(ANA, (ctx) => create(ctx), { now: NOW, keep: true });
    await as('00000000-0000-0000-0000-0000000000f1', async (ctx) => expect(await failure(update(ctx, created, { changes: { concept: 'x' } }))).toEqual({ key: 'not_found' }));
  });
});

const rows_ = (ctx: Ctx, purchaseId: string) => rows(ctx.tx, purchaseId);

describe('deletePurchase', () => {
  test.each([
    ['this', 2, [false, true, false]],
    ['following', 2, [false, true, true]],
    ['all', 1, [true, true, true]],
  ])('"%s" desde la cuota %i marca quién y cuándo, sin borrar filas ni partes', async (scope, from, deleted) => {
    const rows = await as(ANA, async (ctx) => {
      const created = await threeInstallments(ctx);
      await remove(ctx, created, { scope, installmentNumber: from });
      return state(ctx.tx, created.purchaseId);
    });
    expect(rows.map((r) => r.deleted_at !== null)).toEqual(deleted);
    expect(rows.filter((r) => r.deleted_at !== null).every((r) => r.deleted_by === ANA_M && r.deleted_at!.getTime() === NOW.getTime())).toBe(true);
    expect(rows.every((r) => r.shares === 3)).toBe(true);
  });

  test('borrar lo ya borrado (un reintento) no falla ni cambia nada', async () => {
    await as(ANA, async (ctx) => {
      const created = await threeInstallments(ctx);
      await remove(ctx, created);
      const before = await state(ctx.tx, created.purchaseId);
      expect(await remove(ctx, created)).toBeNull();
      expect(await state(ctx.tx, created.purchaseId)).toEqual(before);
    });
  });

  test('con una versión vieja es stale', async () => {
    await as(ANA, async (ctx) => {
      const created = await threeInstallments(ctx);
      await update(ctx, created, { changes: { concept: 'x' } });
      expect(await failure(remove(ctx, created))).toEqual({ key: 'stale' });
      expect((await state(ctx.tx, created.purchaseId)).every((r) => r.deleted_at === null)).toBe(true);
    });
  });

  test('una cuota borrada ya no se puede editar', async () => {
    await as(ANA, async (ctx) => {
      const created = await threeInstallments(ctx);
      const { version } = await update(ctx, created, { changes: { concept: 'a' } });
      await run(ctx, 'deletePurchase', { purchaseId: created.purchaseId, version, scope: 'this', installmentNumber: 3 });
      const [after] = await ctx.tx<{ version: number }[]>`select version from public.purchases where id = ${created.purchaseId}`;
      const v2 = after!.version;
      expect(await failure(run(ctx, 'updatePurchase', { purchaseId: created.purchaseId, version: v2, scope: 'this', installmentNumber: 3, changes: { concept: 'x' } })))
        .toEqual({ key: 'not_found' });
    });
  });

  test('permisos: otro miembro no puede borrar', async () => {
    const common = await asMember(ANA, (ctx) => create(ctx), { now: NOW, keep: true });
    await as(CARO, async (ctx) => expect(await failure(remove(ctx, common))).toEqual({ key: 'no_permission' }));
    const hidden = await asMember(BETO, (ctx) => create(ctx, { split: { scope: 'personal', memberId: BETO_M } }), { now: NOW, keep: true });
    await as(ANA, async (ctx) => expect(await failure(remove(ctx, hidden))).toEqual({ key: 'not_found' }));
  });
});

describe('moveToNextStatement', () => {
  const move = (ctx: Ctx, created: { purchaseId: string; version: number }, shifted: boolean) =>
    run(ctx, 'moveToNextStatement', { purchaseId: created.purchaseId, version: created.version, shifted }) as Promise<{ version: number }>;

  test('pasa cada cuota al resumen siguiente y la devuelve', async () => {
    const got = await as(ANA, async (ctx) => {
      const created = await create(ctx, { methodId: VISA, installments: { count: 2, first: 1 } });
      const moved = await move(ctx, created, true);
      const after = (await state(ctx.tx, created.purchaseId)).map((r) => r.seq);
      const back = await move(ctx, { ...created, version: moved.version }, false);
      return { after, back: (await state(ctx.tx, created.purchaseId)).map((r) => r.seq), moved, created, backVersion: back.version };
    });
    expect(got.after).toEqual([1, 2]);
    expect(got.back).toEqual([0, 1]);
    expect(got.moved.version).toBeGreaterThan(got.created.version);
  });

  test('lo mismo otra vez no cambia nada', async () => {
    await as(ANA, async (ctx) => {
      const created = await create(ctx, { methodId: VISA, shiftStatement: true });
      expect((await move(ctx, created, true)).version).toBe(created.version);
    });
  });

  test('en un medio sin resúmenes es method_mismatch', async () => {
    await as(ANA, async (ctx) => expect(await failure(move(ctx, await create(ctx), true))).toEqual(rule('method_mismatch')));
  });

  test('con una versión vieja es stale; otro miembro no puede', async () => {
    const created = await asMember(ANA, (ctx) => create(ctx, { methodId: VISA }), { now: NOW, keep: true });
    await as(CARO, async (ctx) => expect(await failure(move(ctx, created, true))).toEqual({ key: 'no_permission' }));
    await as(ANA, async (ctx) => expect(await failure(move(ctx, { ...created, version: created.version + 5 }, true))).toEqual({ key: 'stale' }));
  });
});

// ---------------------------------------------------------------------------------------------
// Reintegros
// ---------------------------------------------------------------------------------------------
type Refunded = Created;
const refundInput = (change: Record<string, unknown> = {}) => ({
  id: crypto.randomUUID(), purchasedOn: TODAY, methodId: CASH, amount: 1000, ...change,
});
const looseRefund = (change: Record<string, unknown> = {}) => refundInput({ categoryId: COMIDA, split: { scope: 'common' }, ...change });
const refund = (ctx: Ctx, input: Record<string, unknown>) => run(ctx, 'createRefund', input) as Promise<Refunded>;
const refundRows = (tx: Tx, purchaseId: string) => tx<{
  amount: string; is_refund: boolean; refund_of: string | null; category_id: string; scope: string; visibility: string; paid_by: string;
  seq: number; statement_id: string | null; shares: { m: string; a: string }[];
}[]>`
  select t.amount_minor::text as amount, t.is_refund, t.refund_of_purchase_id as refund_of, t.category_id, t.scope::text as scope,
         t.visibility::text as visibility, t.paid_by_member_id as paid_by, c.seq, t.statement_id,
         (select coalesce(json_agg(json_build_object('m', s.member_id, 'a', s.amount_minor::text) order by s.member_id), '[]'::json)
            from public.transaction_shares s where s.transaction_id = t.id) as shares
    from public.transactions t join public.billing_cycles c on c.id = t.cycle_id where t.purchase_id = ${purchaseId}`;
const sum = (r: { shares: { m: string; a: string }[] }) => r.shares.reduce((total, s) => total + Number(s.a), 0);

describe('createRefund: sin vincular', () => {
  test('común en efectivo: monto y partes negativos que suman exacto (mayor resto, empate por id)', async () => {
    const [row] = await as(ANA, async (ctx) => refundRows(ctx.tx, (await refund(ctx, looseRefund())).purchaseId));
    expect(row).toMatchObject({ amount: '-1000', is_refund: true, refund_of: null, scope: 'common', visibility: 'open', paid_by: ANA_M, statement_id: null });
    expect(amounts(row!)).toEqual({ [ANA_M!]: -334, [BETO_M!]: -333, [CARO_M!]: -333 });
    expect(sum(row!)).toBe(-1000);
  });

  test('cuenta en el período de su fecha', async () => {
    const { created, cycle } = await as(ANA, async (ctx) => {
      const created = await refund(ctx, looseRefund());
      const [cycle] = await ctx.tx`select starts_on::text as "startsOn", ends_on::text as "endsOn"
                                    from public.billing_cycles where ${TODAY}::date between starts_on and ends_on`;
      return { created, cycle };
    });
    expect(created.countsIn).toEqual(cycle);
  });

  test('en un medio con resúmenes cuenta en el de la fecha del reintegro, no en el de la compra', async () => {
    const got = await as(ANA, async (ctx) => {
      const bought = await create(ctx, { methodId: VISA });
      const back = await refund(ctx, looseRefund({ methodId: VISA, purchasedOn: addDays(TODAY, -60) }));
      return { bought: (await rows(ctx.tx, bought.purchaseId))[0]!, back: (await refundRows(ctx.tx, back.purchaseId))[0]! };
    });
    expect(got.back.seq).toBeLessThan(got.bought.cycle_seq);
    expect(got.back.statement_id).not.toBeNull();
  });

  test('quien lo recibió: el pagador del medio; en efectivo, paidById o quien carga', async () => {
    await as(BETO, async (ctx) => {
      expect((await refundRows(ctx.tx, (await refund(ctx, looseRefund({ methodId: VISA }))).purchaseId))[0]!.paid_by).toBe(ANA_M);
      expect((await refundRows(ctx.tx, (await refund(ctx, looseRefund({ paidById: CARO_M }))).purchaseId))[0]!.paid_by).toBe(CARO_M);
      expect((await refundRows(ctx.tx, (await refund(ctx, looseRefund())).purchaseId))[0]!.paid_by).toBe(BETO_M);
      expect(await failure(refund(ctx, looseRefund({ methodId: VISA, paidById: CARO_M })))).toEqual(rule('payer_invalid'));
    });
  });

  test('una fecha de mañana es future_date', async () => {
    await as(ANA, async (ctx) => expect(await failure(refund(ctx, looseRefund({ purchasedOn: addDays(TODAY, 1) })))).toEqual(rule('future_date')));
  });

  test('medio o categoría archivados son archived', async () => {
    await asOwner(async (tx) => {
      await tx`update public.payment_methods set archived_at = now() where id = ${DEBIT}`;
      await tx`update public.categories set archived_at = now() where id = ${COMIDA}`;
    });
    await as(ANA, async (ctx) => {
      expect(await failure(refund(ctx, looseRefund({ methodId: DEBIT })))).toEqual(rule('archived'));
      expect(await failure(refund(ctx, looseRefund()))).toEqual(rule('archived'));
    });
  });

  test('reenviar el mismo id no duplica nada y devuelve lo mismo', async () => {
    const got = await as(ANA, async (ctx) => {
      const input = looseRefund();
      const first = await refund(ctx, input);
      const again = await refund(ctx, input);
      const [n] = await ctx.tx`select (select count(*) from public.purchases)::int as purchases,
                                      (select count(*) from public.transactions)::int as transactions,
                                      (select count(*) from public.transaction_shares)::int as shares`;
      return { first, again, n };
    });
    expect(got.again).toEqual(got.first);
    expect(got.n).toEqual({ purchases: 1, transactions: 1, shares: 3 });
  });
});

describe('createRefund: vinculado', () => {
  test('copia categoría, alcance y visibilidad, y guarda de cuál es', async () => {
    const got = await as(ANA, async (ctx) => {
      const bought = await create(ctx, { categoryId: COMIDA });
      const back = await refund(ctx, refundInput({ refundOf: bought.purchaseId, amount: 400 }));
      return { bought, row: (await refundRows(ctx.tx, back.purchaseId))[0]! };
    });
    expect(got.row).toMatchObject({ amount: '-400', is_refund: true, refund_of: got.bought.purchaseId, category_id: COMIDA, scope: 'common', visibility: 'open' });
    expect(sum(got.row)).toBe(-400);
  });

  test('usa el peso de cada persona en la compra completa (50/30/20 en 3 cuotas)', async () => {
    const parts = [{ memberId: ANA_M, value: 5000 }, { memberId: BETO_M, value: 3000 }, { memberId: CARO_M, value: 2000 }];
    const [row] = await as(ANA, async (ctx) => {
      const bought = await create(ctx, {
        methodId: DEBIT, amount: { kind: 'total', minor: 10000 }, installments: { count: 3, first: 1 },
        split: { scope: 'partial', basis: 'percentage', parts },
      });
      return refundRows(ctx.tx, (await refund(ctx, refundInput({ refundOf: bought.purchaseId, amount: 1000 }))).purchaseId);
    });
    expect(amounts(row!)).toEqual({ [ANA_M!]: -500, [BETO_M!]: -300, [CARO_M!]: -200 });
  });

  test('con una cuota borrada el peso sale solo de las que siguen', async () => {
    const two = (percent: [number, number]) => ({
      scope: 'partial', basis: 'percentage', parts: [{ memberId: ANA_M, value: percent[0] }, { memberId: BETO_M, value: percent[1] }],
    });
    const got = await as(ANA, async (ctx) => {
      const bought = await create(ctx, { methodId: DEBIT, amount: { kind: 'total', minor: 2000 }, installments: { count: 2, first: 1 }, split: two([7000, 3000]) });
      const v2 = await update(ctx, bought, { scope: 'this', installmentNumber: 2, changes: { split: two([3000, 7000]) } });
      const all = (await refundRows(ctx.tx, (await refund(ctx, refundInput({ refundOf: bought.purchaseId }))).purchaseId))[0]!;
      await remove(ctx, { ...bought, version: v2.version }, { scope: 'this', installmentNumber: 2 });
      const left = (await refundRows(ctx.tx, (await refund(ctx, refundInput({ refundOf: bought.purchaseId }))).purchaseId))[0]!;
      return { all, left };
    });
    expect(amounts(got.all)).toEqual({ [ANA_M!]: -500, [BETO_M!]: -500 });
    expect(amounts(got.left)).toEqual({ [ANA_M!]: -700, [BETO_M!]: -300 });
  });

  test('de una compra privada: el reintegro es privado y quien no la ve no puede vincular', async () => {
    const partial = { scope: 'partial', basis: 'equal', parts: [{ memberId: ANA_M, value: 1 }, { memberId: BETO_M, value: 1 }] };
    const keep = { now: NOW, keep: true };
    const bought = await asMember(ANA, (ctx) => create(ctx, { split: partial }), keep);
    const back = await asMember(ANA, (ctx) => refund(ctx, refundInput({ refundOf: bought.purchaseId, amount: 600 })), keep);
    const seen = (user: string) => as(user, async ({ tx }) => (await tx`select visibility::text as v from public.transactions where purchase_id = ${back.purchaseId}`).map((r) => r.v));
    expect(await seen(BETO)).toEqual(['private']);
    expect(await seen(CARO)).toEqual([]);
    await as(CARO, async (ctx) => {
      expect(await failure(refund(ctx, refundInput({ refundOf: bought.purchaseId })))).toEqual({ key: 'not_found' });
    });
  });

  test('una categoría archivada de la original no impide el reintegro', async () => {
    const bought = await asMember(ANA, (ctx) => create(ctx, { categoryId: COMIDA }), { now: NOW, keep: true });
    await asOwner(async (tx) => { await tx`update public.categories set archived_at = now() where id = ${COMIDA}`; });
    await as(ANA, async (ctx) => {
      expect((await refund(ctx, refundInput({ refundOf: bought.purchaseId }))).purchaseId).toBeTruthy();
    });
  });

  test('otro reintegro es refund_invalid; una compra borrada, de otro hogar o inexistente, not_found', async () => {
    const other = crypto.randomUUID();
    await asOwner(async (tx) => {
      await tx`insert into public.purchases (id, household_id, payment_method_id, purchased_on, created_by_member_id)
               values (${other}, '20000000-0000-0000-0000-000000000000', ${AJENO}, private.household_today('20000000-0000-0000-0000-000000000000'), '2f000000-0000-0000-0000-000000000000')`;
    });
    await as(ANA, async (ctx) => {
      const back = await refund(ctx, looseRefund());
      expect(await failure(refund(ctx, refundInput({ refundOf: back.purchaseId })))).toEqual(rule('refund_invalid'));
      const gone = await create(ctx);
      await remove(ctx, gone);
      expect(await failure(refund(ctx, refundInput({ refundOf: gone.purchaseId })))).toEqual({ key: 'not_found' });
      expect(await failure(refund(ctx, refundInput({ refundOf: other })))).toEqual({ key: 'not_found' });
      expect(await failure(refund(ctx, refundInput({ refundOf: crypto.randomUUID() })))).toEqual({ key: 'not_found' });
    });
  });
});

describe('reintegros: editar y borrar', () => {
  test('un reintegro vinculado no cambia categoría ni reparto (se copian de la compra)', async () => {
    await as(ANA, async (ctx) => {
      const bought = await create(ctx);
      const back = await refund(ctx, refundInput({ refundOf: bought.purchaseId }));
      expect(await failure(update(ctx, back, { changes: { categoryId: COMIDA } }))).toEqual(rule('refund_invalid'));
      expect(await failure(update(ctx, back, { changes: { split: { scope: 'personal', memberId: BETO_M } } }))).toEqual(rule('refund_invalid'));
      // Concepto y monto sí.
      await update(ctx, back, { changes: { concept: 'Nota', amount: { kind: 'total', minor: 500 } } });
      expect((await refundRows(ctx.tx, back.purchaseId))[0]).toMatchObject({ amount: '-500', scope: 'common' });
    });
  });

  const live = (tx: Tx, purchaseId: string) => tx<{ id: string; deleted: boolean }[]>`
    select purchase_id as id, deleted_at is not null as deleted from public.transactions where purchase_id = ${purchaseId}`;

  test('editar el monto de un reintegro lo deja negativo, con las partes negativas y su peso', async () => {
    const [row] = await as(ANA, async (ctx) => {
      const back = await refund(ctx, looseRefund({ amount: 1000 }));
      await update(ctx, back, { changes: { amount: { kind: 'total', minor: 2000 } } });
      return refundRows(ctx.tx, back.purchaseId);
    });
    expect(row).toMatchObject({ amount: '-2000', is_refund: true });
    expect(amounts(row!)).toEqual({ [ANA_M!]: -668, [BETO_M!]: -666, [CARO_M!]: -666 }); // conserva el peso 334/333/333
    expect(sum(row!)).toBe(-2000);
  });

  test('editar el reparto de un reintegro deja partes negativas', async () => {
    const [row] = await as(ANA, async (ctx) => {
      const back = await refund(ctx, looseRefund({ amount: 900 }));
      await update(ctx, back, { changes: { split: { scope: 'personal', memberId: BETO_M } } });
      return refundRows(ctx.tx, back.purchaseId);
    });
    expect(row).toMatchObject({ amount: '-900', scope: 'personal', visibility: 'private' });
    expect(amounts(row!)).toEqual({ [BETO_M!]: -900 });
  });

  const withRefunds = async (ctx: Ctx, change: Record<string, unknown> = {}) => {
    const bought = await create(ctx, change);
    const a = await refund(ctx, refundInput({ refundOf: bought.purchaseId, amount: 300 }));
    const b = await refund(ctx, refundInput({ refundOf: bought.purchaseId, amount: 200 }));
    return { bought, a, b };
  };

  test('con refunds "delete" y la compra entera, se borran también sus reintegros', async () => {
    const got = await as(ANA, async (ctx) => {
      const { bought, a, b } = await withRefunds(ctx);
      await remove(ctx, bought, { refunds: 'delete' });
      return Promise.all([bought, a, b].map(async (p) => (await live(ctx.tx, p.purchaseId)).every((x) => x.deleted)));
    });
    expect(got).toEqual([true, true, true]);
  });

  test.each([[undefined], ['keep']])('con refunds %s solo se borra la compra', async (refunds) => {
    const got = await as(ANA, async (ctx) => {
      const { bought, a, b } = await withRefunds(ctx);
      await remove(ctx, bought, refunds === undefined ? {} : { refunds });
      return Promise.all([bought, a, b].map(async (p) => (await live(ctx.tx, p.purchaseId)).every((x) => x.deleted)));
    });
    expect(got).toEqual([true, false, false]);
  });

  test('si la compra sigue con cuotas vivas no toca los reintegros', async () => {
    const got = await as(ANA, async (ctx) => {
      const bought = await threeInstallments(ctx);
      const back = await refund(ctx, refundInput({ refundOf: bought.purchaseId, amount: 300 }));
      await remove(ctx, bought, { scope: 'this', installmentNumber: 2, refunds: 'delete' });
      return (await live(ctx.tx, back.purchaseId)).every((x) => x.deleted);
    });
    expect(got).toBe(false);
  });

  test('borra solo los reintegros que quien llama puede editar', async () => {
    const keep = { now: NOW, keep: true };
    const bought = await asMember(BETO, (ctx) => create(ctx), keep);
    const mine = await asMember(BETO, (ctx) => refund(ctx, refundInput({ refundOf: bought.purchaseId, amount: 300 })), keep);
    const caros = await asMember(CARO, (ctx) => refund(ctx, refundInput({ refundOf: bought.purchaseId, amount: 200 })), keep);
    // Beto no es administrador: no puede con el reintegro de Caro, pero sí con el suyo y con su compra.
    await asMember(BETO, (ctx) => remove(ctx, bought, { refunds: 'delete' }), keep);
    await as(ANA, async ({ tx }) => {
      expect((await live(tx, bought.purchaseId)).every((x) => x.deleted)).toBe(true);
      expect((await live(tx, mine.purchaseId)).every((x) => x.deleted)).toBe(true);
      expect((await live(tx, caros.purchaseId)).every((x) => x.deleted)).toBe(false);
    });
  });

  test('no borra un reintegro privado que quien llama no ve', async () => {
    const keep = { now: NOW, keep: true };
    const bought = await asMember(ANA, (ctx) => create(ctx), keep);
    // Un reintegro personal de Caro, privado, que después se vincula a la compra (así lo vería solo Caro).
    const secret = await asMember(CARO, (ctx) => refund(ctx, looseRefund({ split: { scope: 'personal', memberId: CARO_M } })), keep);
    await asOwner(async (tx) => { await tx`update public.transactions set refund_of_purchase_id = ${bought.purchaseId} where purchase_id = ${secret.purchaseId}`; });
    await as(ANA, (ctx) => remove(ctx, bought, { refunds: 'delete' }));
    const [row] = await asOwner(async (tx) => tx`select deleted_at is not null as deleted from public.transactions where purchase_id = ${secret.purchaseId}`);
    expect(row).toEqual({ deleted: false });
  });
});

describe('monedas', () => {
  beforeEach(async () => {
    await asOwner(async (tx) => { await tx`insert into public.categories (id, household_id, name) values (${OTRA}, ${HH}, 'Otra')`; });
  });

  /** La moneda de la compra y las de sus cuotas. */
  const currencies = async (tx: Tx, purchaseId: string) => {
    const [purchased] = await tx<{ c: string }[]>`select currency_code::text as c from public.purchases where id = ${purchaseId}`;
    const installments = await tx<{ c: string }[]>`
      select currency_code::text as c from public.transactions where purchase_id = ${purchaseId} order by installment_number`;
    return [purchased!.c, ...installments.map((i) => i.c)];
  };
  /** Lo que Ana ve que le deben o debe, por persona y moneda. */
  const balances = async (tx: Tx) => Object.fromEntries((await tx<{ other: string; currency: string; owed: number }[]>`
    select other_member_id as other, currency_code as currency, owed_minor::int as owed from public.my_balances()`)
    .map((r) => [`${r.other === BETO_M ? 'Beto' : 'Caro'} ${r.currency}`, r.owed]));
  const keep = <T>(userId: string, work: (ctx: Ctx) => Promise<T>) => asMember(userId, work, { now: NOW, keep: true });
  const linked = (ctx: Ctx, original: Created, change: Record<string, unknown> = {}) => run(ctx, 'createRefund',
    { id: crypto.randomUUID(), purchasedOn: TODAY, methodId: CASH, amount: 100, refundOf: original.purchaseId, ...change }) as Promise<Created>;
  const toUsd = { currencyCode: 'USD', amount: { kind: 'total', minor: 300 } };

  test('sin moneda, la compra queda en la del hogar; con USD, todas las cuotas en USD', async () => {
    const got = await as(ANA, async (ctx) => [
      await currencies(ctx.tx, (await threeInstallments(ctx)).purchaseId),
      await currencies(ctx.tx, (await threeInstallments(ctx, { currencyCode: 'USD' })).purchaseId),
    ]);
    expect(got).toEqual([['ARS', 'ARS', 'ARS', 'ARS'], ['USD', 'USD', 'USD', 'USD']]);
  });

  test('una moneda que no existe es bad_input', async () => {
    expect(await failure(as(ANA, (ctx) => create(ctx, { currencyCode: 'XYZ' })))).toMatchObject({ key: 'bad_input' });
    expect(await failure(as(ANA, (ctx) => run(ctx, 'createRefund', { id: crypto.randomUUID(), purchasedOn: TODAY, methodId: CASH, amount: 100,
      categoryId: COMIDA, split: { scope: 'common' }, currencyCode: 'XYZ' })))).toMatchObject({ key: 'bad_input' });
  });

  test('el reintegro vinculado toma la moneda de la compra; si se escribió en otra es stale; el suelto elige', async () => {
    const got = await as(ANA, async (ctx) => {
      const original = await create(ctx, { currencyCode: 'USD' });
      const own = await linked(ctx, original, { currencyCode: 'USD' });
      const loose = await run(ctx, 'createRefund', { id: crypto.randomUUID(), purchasedOn: TODAY, methodId: CASH, amount: 100,
        categoryId: COMIDA, split: { scope: 'common' }, currencyCode: 'BRL' }) as Created;
      return [await currencies(ctx.tx, own.purchaseId), await currencies(ctx.tx, loose.purchaseId)];
    });
    expect(got).toEqual([['USD', 'USD'], ['BRL', 'BRL']]);
    expect(await failure(as(ANA, async (ctx) => linked(ctx, await create(ctx), { currencyCode: 'USD' })))).toEqual({ key: 'stale' });
  });

  test('cambiar moneda y monto con alcance "todas" cambia todas las cuotas y los saldos', async () => {
    const got = await as(ANA, async (ctx) => {
      const created = await create(ctx, { methodId: DEBIT, amount: { kind: 'total', minor: 9000 }, installments: { count: 3, first: 1 } });
      const before = await balances(ctx.tx);
      await update(ctx, created, { changes: { currencyCode: 'USD', amount: { kind: 'total', minor: 900 } } });
      return { before, after: await balances(ctx.tx), currencies: await currencies(ctx.tx, created.purchaseId) };
    });
    // Solo cuenta la cuota de este período.
    expect(got.before).toEqual({ 'Beto ARS': -1000, 'Caro ARS': -1000 });
    expect(got.after).toEqual({ 'Beto USD': -100, 'Caro USD': -100 });
    expect(got.currencies).toEqual(['USD', 'USD', 'USD', 'USD']);
  });

  test('cambiar la moneda sin monto es bad_input', async () => {
    expect(await failure(as(ANA, async (ctx) => update(ctx, await create(ctx), { changes: { currencyCode: 'USD' } }))))
      .toMatchObject({ key: 'bad_input' });
  });

  test('cambiar la moneda de algunas cuotas no se puede; en una compra de una sola, "esta" alcanza', async () => {
    for (const scope of ['this', 'following'] as const) {
      expect(await failure(as(ANA, async (ctx) => update(ctx, await threeInstallments(ctx), { scope, installmentNumber: 2, changes: toUsd }))))
        .toEqual(rule('currency_whole_purchase'));
    }
    const got = await as(ANA, async (ctx) => {
      const created = await create(ctx);
      await update(ctx, created, { scope: 'this', changes: toUsd });
      return currencies(ctx.tx, created.purchaseId);
    });
    expect(got).toEqual(['USD', 'USD']);
  });

  test('después de cambiar, el monto de una cuota se ajusta en la moneda nueva', async () => {
    const got = await as(ANA, async (ctx) => {
      const created = await threeInstallments(ctx);
      const changed = await update(ctx, created, { changes: toUsd });
      await update(ctx, { ...created, version: changed.version }, { scope: 'this', installmentNumber: 2, changes: { amount: { kind: 'total', minor: 130 } } });
      return { amounts: (await rows(ctx.tx, created.purchaseId)).map((r) => r.amount), currencies: await currencies(ctx.tx, created.purchaseId) };
    });
    expect(got).toEqual({ amounts: ['100', '130', '100'], currencies: ['USD', 'USD', 'USD', 'USD'] });
  });

  test('editar sin mandar moneda la conserva', async () => {
    const got = await as(ANA, async (ctx) => {
      const created = await create(ctx, { currencyCode: 'USD' });
      await update(ctx, created, { changes: { concept: 'Cena', categoryId: OTRA, amount: { kind: 'total', minor: 2000 },
        split: { scope: 'personal', memberId: BETO_M } } });
      return currencies(ctx.tx, created.purchaseId);
    });
    expect(got).toEqual(['USD', 'USD']);
  });

  test('con un reintegro vivo no se cambia; con el reintegro borrado, sí', async () => {
    expect(await failure(as(ANA, async (ctx) => {
      const created = await create(ctx);
      await linked(ctx, created);
      return update(ctx, created, { changes: toUsd });
    }))).toEqual(rule('currency_has_refunds'));
    const got = await as(ANA, async (ctx) => {
      const created = await create(ctx);
      const refunded = await linked(ctx, created);
      await remove(ctx, refunded);
      await update(ctx, created, { changes: toUsd });
      return currencies(ctx.tx, created.purchaseId);
    });
    expect(got).toEqual(['USD', 'USD']);
  });

  test('un reintegro que quien edita no ve también lo impide', async () => {
    const created = await keep(ANA, (ctx) => create(ctx));
    await asOwner(async (tx) => {
      const [refund] = await tx<{ id: string }[]>`
        insert into public.purchases (id, household_id, payment_method_id, purchased_on, created_by_member_id)
        values (gen_random_uuid(), ${HH}, ${CASH}, ${TODAY}, ${BETO_M!}) returning id`;
      await tx`insert into public.transactions (household_id, purchase_id, cycle_id, category_id, payment_method_id, paid_by_member_id,
                 purchased_on, amount_minor, is_refund, refund_of_purchase_id, scope, visibility, created_by_member_id)
               values (${HH}, ${refund!.id}, 'c0000000-0000-0000-0000-000000000000', ${COMIDA}, ${CASH}, ${BETO_M!}, ${TODAY}, -100, true,
                 ${created.purchaseId}, 'personal', 'private', ${BETO_M!})`;
    });
    expect(await failure(as(ANA, (ctx) => update(ctx, created, { changes: toUsd })))).toEqual(rule('currency_has_refunds'));
  });

  test('un reintegro vinculado no cambia de moneda', async () => {
    expect(await failure(as(ANA, async (ctx) => update(ctx, await linked(ctx, await create(ctx)), { changes: toUsd }))))
      .toEqual(rule('refund_invalid'));
  });

  test('mandar la moneda que ya tiene no pide nada más', async () => {
    const got = await as(ANA, async (ctx) => {
      const created = await threeInstallments(ctx);
      await linked(ctx, created);
      await update(ctx, created, { scope: 'this', installmentNumber: 2, changes: { currencyCode: 'ARS', amount: { kind: 'total', minor: 50 } } });
      return currencies(ctx.tx, created.purchaseId);
    });
    expect(got).toEqual(['ARS', 'ARS', 'ARS', 'ARS']);
  });
});
