// Fijos: guardar, confirmar, saltear y sincronizar. Lo que se mira se lee como esa persona, por las
// políticas; los medios se arman con SQL como dueño: lo que se prueba es la operación.
import { addDays, todayIn } from '@/domain/dateRule.ts';
import type { Ctx } from '../db.ts';
import { toFailure } from '../errors.ts';
import { ANA, asMember, asOwner, BETO, CARO, seedHome } from '../test/harness.ts';
import { parseCall, runCall } from './index.ts';

const NOW = new Date();
const TZ = 'America/Argentina/Buenos_Aires';
const TODAY = todayIn(TZ, NOW);
const HH = '10000000-0000-0000-0000-000000000000';
const [ANA_M, BETO_M, CARO_M] = ['1a', '1b', '1c'].map((p) => `${p}000000-0000-0000-0000-000000000000`);
const COMIDA = 'ca000000-0000-0000-0000-000000000000';
const AJENA = 'cb000000-0000-0000-0000-000000000000';
const CASH = 'd1000000-0000-0000-0000-000000000000'; // sin pagador ni cuotas
const VISA = 'd3000000-0000-0000-0000-000000000000'; // paga Ana, cuotas, cierre el 20 y vence el 5
const AJENO = 'd9000000-0000-0000-0000-000000000000'; // del otro hogar
const TARJETA = 'e2000000-0000-0000-0000-000000000000'; // adicional de Beto en VISA
const TARJETA_DE_CASH = 'e3000000-0000-0000-0000-000000000000';

beforeEach(async () => {
  await seedHome();
  await asOwner(async (tx) => {
    await tx`insert into public.payment_methods (id, household_id, name, payer_member_id, allows_installments, closing_rule, due_rule) values
      (${CASH}, ${HH}, 'Efectivo', null, false, null, null),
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
/** Lo que hace queda hasta el final de la prueba (para mirarlo después como otra persona). */
const kept = <T>(userId: string, work: (ctx: Ctx) => Promise<T>) => asMember(userId, work, { now: NOW, keep: true });
const failure = (promise: Promise<unknown>) => promise.then(
  () => { throw new Error('se esperaba un error'); },
  (e: unknown) => toFailure(e).error,
);
const rule = (reason: string) => ({ key: 'rule', reason });

type Saved = { recurringId: string; version: number };
const fijo = (change: Record<string, unknown> = {}) => ({
  id: crypto.randomUUID(), concept: 'Alquiler', categoryId: COMIDA, methodId: CASH, estimated: 100000,
  dateRule: { kind: 'day_of_month', day: 10 }, autoConfirm: false, split: { scope: 'common' }, startsOn: TODAY, ...change,
});
const save = (ctx: Ctx, change: Record<string, unknown> = {}) => run(ctx, 'saveRecurring', fijo(change)) as Promise<Saved>;
const edit = (ctx: Ctx, created: Saved, change: Record<string, unknown> = {}) =>
  run(ctx, 'saveRecurring', { ...fijo(), ...change, id: created.recurringId, version: created.version }) as Promise<Saved>;

type Tx = Ctx['tx'];
const recurring = (tx: Tx, id: string) => tx<{
  split_basis: string | null; scope: string; visibility: string; version: number; estimated: string; ends_on: string | null;
  shares: { m: string; w: string }[];
}[]>`
  select r.split_basis::text, r.scope::text as scope, r.visibility::text as visibility, r.version, r.estimated_minor::text as estimated,
         r.ends_on::text, (select coalesce(json_agg(json_build_object('m', s.member_id, 'w', s.weight::text) order by s.member_id), '[]'::json)
                            from public.recurring_shares s where s.recurring_id = r.id) as shares
    from public.recurring_expenses r where r.id = ${id}`;
const occurrences = (tx: Tx, id: string) => tx<{ expected_on: string; estimated: string; status: string }[]>`
  select expected_on::text, estimated_minor::text as estimated, status::text from public.recurring_occurrences
   where recurring_id = ${id} order by expected_on`;

describe('saveRecurring: crear', () => {
  test('un fijo común sigue la regla del hogar: sin partes propias, abierto, versión 1', async () => {
    const [row] = await as(ANA, async (ctx) => recurring(ctx.tx, (await save(ctx)).recurringId));
    expect(row).toMatchObject({ split_basis: null, scope: 'common', visibility: 'open', version: 1, estimated: '100000', shares: [] });
  });

  test('reenviar el mismo id devuelve lo mismo y no duplica', async () => {
    await as(ANA, async (ctx) => {
      const input = fijo();
      const first = await run(ctx, 'saveRecurring', input);
      expect(await run(ctx, 'saveRecurring', input)).toEqual(first);
      const [count] = await ctx.tx`select count(*)::int as n from public.recurring_expenses where id = ${input.id}`;
      expect(count!.n).toBe(1);
    });
  });

  test('algunas personas 70/30 guarda su base y sus partes', async () => {
    const splits = { scope: 'partial', basis: 'percentage', parts: [{ memberId: ANA_M, value: 7000 }, { memberId: CARO_M, value: 3000 }] };
    const [row] = await as(ANA, async (ctx) => recurring(ctx.tx, (await save(ctx, { split: splits })).recurringId));
    expect(row).toMatchObject({ split_basis: 'percentage', scope: 'partial', visibility: 'open' });
    expect(row!.shares).toEqual([{ m: ANA_M, w: '70.00' }, { m: CARO_M, w: '30.00' }]);
  });

  test('con una persona privada el fijo es privado y quien no participa no lo ve', async () => {
    const split = { scope: 'partial', basis: 'equal', parts: [{ memberId: ANA_M, value: 1 }, { memberId: BETO_M, value: 1 }] };
    const id = await kept(ANA, async (ctx) => {
      const created = await save(ctx, { split });
      expect((await recurring(ctx.tx, created.recurringId))[0]!.visibility).toBe('private');
      return created.recurringId;
    });
    await as(CARO, async (ctx) => expect(await recurring(ctx.tx, id)).toEqual([]));
    await as(BETO, async (ctx) => expect(await recurring(ctx.tx, id)).toHaveLength(1));
  });

  test('medio, categoría o tarjeta archivados o de otro hogar o de otro medio se rechazan', async () => {
    await asOwner(async (tx) => {
      await tx`update public.payment_methods set archived_at = now() where id = ${CASH}`;
    });
    await as(ANA, async (ctx) => {
      expect(await failure(save(ctx))).toEqual(rule('archived'));
      expect(await failure(save(ctx, { methodId: AJENO }))).toEqual({ key: 'not_found' });
      expect(await failure(save(ctx, { methodId: VISA, categoryId: AJENA }))).toEqual({ key: 'not_found' });
      expect(await failure(save(ctx, { methodId: VISA, cardId: TARJETA_DE_CASH }))).toEqual({ key: 'not_found' });
    });
  });

  test('el pagador de un medio con pagador no se cambia', async () => {
    await as(CARO, async (ctx) => {
      expect(await failure(save(ctx, { methodId: VISA, paidById: CARO_M }))).toEqual(rule('payer_invalid'));
    });
  });

  test('un inicio anterior al período actual o a más de un año se rechaza', async () => {
    await as(ANA, async (ctx) => {
      expect(await failure(save(ctx, { startsOn: addDays(TODAY, -25) }))).toEqual(rule('date_too_far'));
      expect(await failure(save(ctx, { startsOn: addDays(TODAY, 400) }))).toEqual(rule('date_too_far'));
    });
  });
});

describe('saveRecurring: editar y terminar', () => {
  test('con una versión vieja es stale y no cambia nada', async () => {
    await as(ANA, async (ctx) => {
      const created = await save(ctx);
      expect(await failure(edit(ctx, { ...created, version: created.version + 5 }, { estimated: 5 }))).toEqual({ key: 'stale' });
      expect((await recurring(ctx.tx, created.recurringId))[0]!.estimated).toBe('100000');
    });
  });

  test('con la versión vigente cambia estimación y reparto y sube la versión', async () => {
    await as(ANA, async (ctx) => {
      const created = await save(ctx);
      const split = { scope: 'partial', basis: 'equal', parts: [{ memberId: ANA_M, value: 1 }, { memberId: CARO_M, value: 1 }] };
      const next = await edit(ctx, created, { estimated: 120000, split });
      expect(next.version).toBeGreaterThan(created.version);
      expect((await recurring(ctx.tx, created.recurringId))[0]).toMatchObject({ estimated: '120000', split_basis: 'equal', scope: 'partial' });
      expect((await recurring(ctx.tx, created.recurringId))[0]!.shares).toHaveLength(2);
    });
  });

  test('un miembro común no edita el fijo de otro; un administrador sí edita uno común ajeno', async () => {
    const byAna = await kept(ANA, (ctx) => save(ctx));
    await as(CARO, async (ctx) => expect(await failure(edit(ctx, byAna, { estimated: 5 }))).toEqual({ key: 'no_permission' }));
    const byCaro = await kept(CARO, (ctx) => save(ctx));
    await as(ANA, async (ctx) => expect((await edit(ctx, byCaro, { estimated: 5 })).version).toBeGreaterThan(byCaro.version));
  });

  test('editar un fijo que no existe es not_found', async () => {
    await as(ANA, async (ctx) => {
      expect(await failure(edit(ctx, { recurringId: crypto.randomUUID(), version: 1 }))).toEqual({ key: 'not_found' });
    });
  });

  test('editar un fijo viejo no vuelve a exigir un inicio del período actual', async () => {
    // Como dueño: un fijo que empezó hace meses.
    const old = await asOwner(async (tx) => {
      const id = crypto.randomUUID();
      await tx`insert into public.recurring_expenses (id, household_id, concept, category_id, payment_method_id, paid_by_member_id, estimated_minor,
                 date_rule, scope, visibility, starts_on, created_by_member_id)
               values (${id}, ${HH}, 'Viejo', ${COMIDA}, ${CASH}, ${ANA_M!}, 1000, '{"kind":"day_of_month","day":10}', 'common', 'open',
                 ${addDays(TODAY, -90)}, ${ANA_M!})`;
      return { recurringId: id, version: 1 };
    });
    await as(ANA, async (ctx) => {
      expect((await edit(ctx, old, { startsOn: addDays(TODAY, -90), concept: 'Nuevo' })).version).toBe(2);
    });
  });
});

describe('saveRecurring: las ocurrencias pendientes', () => {
  const pending = (tx: Tx, recurringId: string, expectedOn: string) => tx`
    insert into public.recurring_occurrences (household_id, recurring_id, cycle_id, expected_on, estimated_minor)
    values (${HH}, ${recurringId}, 'c0000000-0000-0000-0000-000000000000', ${expectedOn}, 100000)`;

  test('terminar el fijo saltea las pendientes con fecha posterior al fin', async () => {
    const created = await kept(ANA, (ctx) => save(ctx));
    await asOwner((tx) => pending(tx, created.recurringId, addDays(TODAY, 3)));
    await as(ANA, async (ctx) => {
      await edit(ctx, created, { endsOn: TODAY });
      expect((await occurrences(ctx.tx, created.recurringId)).map((o) => o.status)).toEqual(['skipped']);
    });
  });

  test('cambiar la estimación y la regla actualiza las pendientes', async () => {
    const created = await kept(ANA, (ctx) => save(ctx));
    await asOwner((tx) => pending(tx, created.recurringId, addDays(TODAY, 1)));
    const day = Number(addDays(TODAY, 2).slice(8));
    await as(ANA, async (ctx) => {
      await edit(ctx, created, { estimated: 200000, dateRule: { kind: 'day_of_month', day } });
      expect(await occurrences(ctx.tx, created.recurringId)).toEqual([{ expected_on: addDays(TODAY, 2), estimated: '200000', status: 'pending' }]);
    });
  });
});
