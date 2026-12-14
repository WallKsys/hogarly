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
  const pending = async (tx: Tx, recurringId: string, expectedOn: string) => {
    await tx`delete from public.recurring_occurrences where recurring_id = ${recurringId}`;
    await tx`
    insert into public.recurring_occurrences (household_id, recurring_id, cycle_id, expected_on, estimated_minor)
    values (${HH}, ${recurringId}, 'c0000000-0000-0000-0000-000000000000', ${expectedOn}, 100000)`;
  };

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

  // Un alquiler que sube: el mes que quedó sin confirmar sigue valiendo lo de entonces.
  test('lo pendiente de un período que ya terminó queda como estaba', async () => {
    const created = await kept(ANA, (ctx) => save(ctx));
    await asOwner(async (tx) => {
      await pending(tx, created.recurringId, addDays(TODAY, 1));
      await tx`insert into public.billing_cycles (id, household_id, seq, starts_on, ends_on)
               values ('c9000000-0000-0000-0000-000000000000', ${HH}, -1, current_date - 50, current_date - 21)`;
      await tx`insert into public.recurring_occurrences (household_id, recurring_id, cycle_id, expected_on, estimated_minor)
               values (${HH}, ${created.recurringId}, 'c9000000-0000-0000-0000-000000000000', current_date - 30, 100000)`;
    });
    await as(ANA, async (ctx) => {
      await edit(ctx, created, { estimated: 200000, endsOn: TODAY });
      expect((await occurrences(ctx.tx, created.recurringId)).map((o) => [o.estimated, o.status])).toEqual([['100000', 'pending'], ['100000', 'skipped']]);
    });
  });
});

// ---------------------------------------------------------------------------------------------
// Confirmar y saltear
// ---------------------------------------------------------------------------------------------
type Confirmed = { purchaseId: string; version: number; countsIn: { startsOn: string; endsOn: string } };
const C0 = 'c0000000-0000-0000-0000-000000000000';

/** Un fijo de Ana (o de quien se pida) con su ocurrencia pendiente en el período actual. */
async function withOccurrence(change: Record<string, unknown> = {}, { by = ANA, expectedOn = TODAY, estimated = 100000 } = {}) {
  const saved = await kept(by, (ctx) => save(ctx, change));
  const occurrenceId = crypto.randomUUID();
  await asOwner(async (tx) => {
    await tx`delete from public.recurring_occurrences where recurring_id = ${saved.recurringId}`;
    await tx`insert into public.recurring_occurrences (id, household_id, recurring_id, cycle_id, expected_on, estimated_minor)
             values (${occurrenceId}, ${HH}, ${saved.recurringId}, ${C0}, ${expectedOn}, ${estimated})`;
  });
  return { ...saved, occurrenceId };
}
const confirm = (ctx: Ctx, occurrenceId: string, change: Record<string, unknown> = {}) =>
  run(ctx, 'confirmOccurrence', { occurrenceId, ...change }) as Promise<Confirmed>;
const skip = (ctx: Ctx, occurrenceId: string) => run(ctx, 'skipOccurrence', { occurrenceId });
const expense = (tx: Tx, purchaseId: string) => tx<{
  concept: string | null; category_id: string; payment_method_id: string; paid_by: string; amount: string; purchased_on: string;
  scope: string; visibility: string; shares: { m: string; a: string }[]; n: number;
}[]>`
  select t.concept, t.category_id, t.payment_method_id, t.paid_by_member_id as paid_by, t.amount_minor::text as amount,
         t.purchased_on::text, t.scope::text as scope, t.visibility::text as visibility, count(*) over ()::int as n,
         (select coalesce(json_agg(json_build_object('m', s.member_id, 'a', s.amount_minor::text) order by s.member_id), '[]'::json)
            from public.transaction_shares s where s.transaction_id = t.id) as shares
    from public.transactions t where t.purchase_id = ${purchaseId}`;
const occurrenceRow = (tx: Tx, id: string) => tx<{ status: string; transaction_id: string | null; estimated: string }[]>`
  select status::text, transaction_id, estimated_minor::text as estimated from public.recurring_occurrences where id = ${id}`;
const sharesOf = (r: { shares: { m: string; a: string }[] }) => Object.fromEntries(r.shares.map((s) => [s.m, Number(s.a)]));

describe('confirmOccurrence', () => {
  test('crea el gasto con los datos del fijo y el reparto vigente del hogar, y la ocurrencia queda confirmada', async () => {
    const { occurrenceId } = await withOccurrence({ concept: 'Internet' });
    await as(ANA, async (ctx) => {
      const done = await confirm(ctx, occurrenceId);
      expect(done.purchaseId).toBe(occurrenceId);
      const [row] = await expense(ctx.tx, done.purchaseId);
      expect(row).toMatchObject({ concept: 'Internet', category_id: COMIDA, payment_method_id: CASH, paid_by: ANA_M, amount: '100000',
        scope: 'common', visibility: 'open', purchased_on: TODAY, n: 1 });
      expect(sharesOf(row!)).toEqual({ [ANA_M!]: 33334, [BETO_M!]: 33333, [CARO_M!]: 33333 });
      const [occ] = await occurrenceRow(ctx.tx, occurrenceId);
      expect(occ!.status).toBe('confirmed');
      expect(occ!.transaction_id).not.toBeNull();
    });
  });

  test('un fijo 70/30 reparte con su propio reparto', async () => {
    const split = { scope: 'partial', basis: 'percentage', parts: [{ memberId: ANA_M, value: 7000 }, { memberId: CARO_M, value: 3000 }] };
    const { occurrenceId } = await withOccurrence({ split });
    await as(ANA, async (ctx) => {
      const [row] = await expense(ctx.tx, (await confirm(ctx, occurrenceId)).purchaseId);
      expect(row).toMatchObject({ scope: 'partial' });
      expect(sharesOf(row!)).toEqual({ [ANA_M!]: 70000, [CARO_M!]: 30000 });
    });
  });

  test('con otro monto el gasto sale con ese monto y la ocurrencia conserva su estimación', async () => {
    const { occurrenceId } = await withOccurrence();
    await as(ANA, async (ctx) => {
      const [row] = await expense(ctx.tx, (await confirm(ctx, occurrenceId, { amount: 5000 })).purchaseId);
      expect(row!.amount).toBe('5000');
      expect((await occurrenceRow(ctx.tx, occurrenceId))[0]!.estimated).toBe('100000');
    });
  });

  test('updateEstimate cambia la estimación del fijo y sube su versión; sin él, no', async () => {
    const withIt = await withOccurrence();
    await as(ANA, async (ctx) => {
      await confirm(ctx, withIt.occurrenceId, { amount: 5000, updateEstimate: true });
      expect((await recurring(ctx.tx, withIt.recurringId))[0]).toMatchObject({ estimated: '5000', version: withIt.version + 1 });
    });
    const without = await withOccurrence();
    await as(ANA, async (ctx) => {
      await confirm(ctx, without.occurrenceId, { amount: 5000 });
      expect((await recurring(ctx.tx, without.recurringId))[0]).toMatchObject({ estimated: '100000', version: without.version });
    });
  });

  test('la fecha es la esperada, o hoy si la esperada es futura', async () => {
    const past = await withOccurrence({}, { expectedOn: addDays(TODAY, -3) });
    const future = await withOccurrence({}, { expectedOn: addDays(TODAY, 3) });
    await as(ANA, async (ctx) => {
      expect((await expense(ctx.tx, (await confirm(ctx, past.occurrenceId)).purchaseId))[0]!.purchased_on).toBe(addDays(TODAY, -3));
      expect((await expense(ctx.tx, (await confirm(ctx, future.occurrenceId)).purchaseId))[0]!.purchased_on).toBe(TODAY);
    });
  });

  test('confirmar dos veces devuelve lo mismo y deja un solo gasto; una salteada no se confirma', async () => {
    const { occurrenceId } = await withOccurrence();
    await as(ANA, async (ctx) => {
      const first = await confirm(ctx, occurrenceId);
      expect(await confirm(ctx, occurrenceId, { amount: 7 })).toEqual(first);
      expect((await expense(ctx.tx, first.purchaseId))).toHaveLength(1);
    });
    const skipped = await withOccurrence();
    await as(ANA, async (ctx) => {
      await skip(ctx, skipped.occurrenceId);
      expect(await failure(confirm(ctx, skipped.occurrenceId))).toEqual(rule('occurrence_done'));
    });
  });

  test('un miembro común no confirma el fijo de otro; quien no ve un fijo privado recibe not_found', async () => {
    const common = await withOccurrence();
    await as(CARO, async (ctx) => expect(await failure(confirm(ctx, common.occurrenceId))).toEqual({ key: 'no_permission' }));
    const split = { scope: 'partial', basis: 'equal', parts: [{ memberId: ANA_M, value: 1 }, { memberId: BETO_M, value: 1 }] };
    const hidden = await withOccurrence({ split });
    await as(CARO, async (ctx) => expect(await failure(confirm(ctx, hidden.occurrenceId))).toEqual({ key: 'not_found' }));
    await as(ANA, async (ctx) => expect((await expense(ctx.tx, (await confirm(ctx, hidden.occurrenceId)).purchaseId))[0]!.visibility).toBe('private'));
  });

  test('con el medio archivado falla y la ocurrencia sigue pendiente', async () => {
    const { occurrenceId } = await withOccurrence();
    await asOwner((tx) => tx`update public.payment_methods set archived_at = now() where id = ${CASH}`);
    await as(ANA, async (ctx) => {
      expect(await failure(confirm(ctx, occurrenceId))).toEqual(rule('archived'));
    });
    await as(ANA, async (ctx) => expect((await occurrenceRow(ctx.tx, occurrenceId))[0]!.status).toBe('pending'));
  });
});

describe('skipOccurrence', () => {
  test('deja la ocurrencia salteada y sin gasto; saltear dos veces no falla', async () => {
    const { occurrenceId } = await withOccurrence();
    await as(ANA, async (ctx) => {
      expect(await skip(ctx, occurrenceId)).toBeNull();
      expect(await skip(ctx, occurrenceId)).toBeNull();
      expect((await occurrenceRow(ctx.tx, occurrenceId))[0]).toMatchObject({ status: 'skipped', transaction_id: null });
    });
  });

  test('una confirmada no se saltea, y un miembro común no saltea la de otro', async () => {
    const done = await withOccurrence();
    await as(ANA, async (ctx) => {
      await confirm(ctx, done.occurrenceId);
      expect(await failure(skip(ctx, done.occurrenceId))).toEqual(rule('occurrence_done'));
    });
    const other = await withOccurrence();
    await as(CARO, async (ctx) => expect(await failure(skip(ctx, other.occurrenceId))).toEqual({ key: 'no_permission' }));
  });
});

// ---------------------------------------------------------------------------------------------
// Sincronizar: crear las ocurrencias de cada período y confirmar las automáticas
// ---------------------------------------------------------------------------------------------
const C_PAST = 'c9000000-0000-0000-0000-000000000000';
const dayOf = (date: string) => ({ kind: 'day_of_month', day: Number(date.slice(8)) });
const sync = (ctx: Ctx) => run(ctx, 'syncRecurring', {}) as Promise<{ created: number; confirmed: number }>;
const allOccurrences = (tx: Tx, recurringId: string) => tx<{ cycle_id: string; expected_on: string; status: string }[]>`
  select cycle_id, expected_on::text, status::text from public.recurring_occurrences where recurring_id = ${recurringId} order by expected_on`;

/** Un fijo escrito como dueño, sin ocurrencias, para ver qué hace la sincronización. */
async function owned(change: Record<string, unknown> = {}) {
  const row = {
    id: crypto.randomUUID(), concept: 'Gas', category_id: COMIDA, method_id: CASH, estimated: 100000, rule: dayOf(addDays(TODAY, 2)),
    auto: false, basis: null as string | null, scope: 'common', visibility: 'open', starts_on: TODAY, ends_on: null as string | null,
    created_by: ANA_M!, ...change,
  };
  await asOwner(async (tx) => {
    await tx`insert into public.recurring_expenses (id, household_id, concept, category_id, payment_method_id, paid_by_member_id, estimated_minor,
               date_rule, auto_confirm, split_basis, scope, visibility, starts_on, ends_on, created_by_member_id)
             values (${row.id}, ${HH}, ${row.concept}, ${row.category_id}, ${row.method_id}, ${ANA_M!}, ${row.estimated}, ${tx.json(row.rule)},
               ${row.auto}, ${row.basis as never}, ${row.scope as never}, ${row.visibility as never}, ${row.starts_on}, ${row.ends_on}, ${row.created_by})`;
  });
  return row.id;
}

describe('syncRecurring: ocurrencias', () => {
  test('al guardar un fijo, su fecha cae en el período actual y queda una pendiente con la estimación', async () => {
    await as(ANA, async (ctx) => {
      const created = await save(ctx, { dateRule: dayOf(addDays(TODAY, 2)) });
      expect(await occurrences(ctx.tx, created.recurringId)).toEqual([{ expected_on: addDays(TODAY, 2), estimated: '100000', status: 'pending' }]);
    });
  });

  test('sincronizar dos veces no duplica', async () => {
    const id = await owned();
    await as(ANA, async (ctx) => {
      expect(await sync(ctx)).toEqual({ created: 1, confirmed: 0 });
      expect(await sync(ctx)).toEqual({ created: 0, confirmed: 0 });
      expect(await allOccurrences(ctx.tx, id)).toHaveLength(1);
    });
  });

  test('una por período que ya empezó, y ninguna de los futuros', async () => {
    await asOwner((tx) => tx`insert into public.billing_cycles (id, household_id, seq, starts_on, ends_on)
                             values (${C_PAST}, ${HH}, -1, current_date - 50, current_date - 21)`);
    const id = await owned({ starts_on: addDays(TODAY, -55) });
    await as(ANA, async (ctx) => {
      expect((await sync(ctx)).created).toBe(2);
      expect((await allOccurrences(ctx.tx, id)).map((o) => o.cycle_id)).toEqual([C_PAST, C0]);
    });
  });

  test('con un fin pasado no se crean las de períodos posteriores', async () => {
    await asOwner((tx) => tx`insert into public.billing_cycles (id, household_id, seq, starts_on, ends_on)
                             values (${C_PAST}, ${HH}, -1, current_date - 50, current_date - 21)`);
    const id = await owned({ starts_on: addDays(TODAY, -55), ends_on: addDays(TODAY, -1) });
    await as(ANA, async (ctx) => {
      await sync(ctx);
      expect((await allOccurrences(ctx.tx, id)).map((o) => o.cycle_id)).toEqual([C_PAST]);
    });
  });

  test('un fijo que empieza a mitad de período, con su fecha ya pasada, espera al siguiente', async () => {
    const id = await owned({ rule: dayOf(addDays(TODAY, -3)), starts_on: TODAY });
    await as(ANA, async (ctx) => {
      expect(await sync(ctx)).toEqual({ created: 0, confirmed: 0 });
      expect(await allOccurrences(ctx.tx, id)).toEqual([]);
    });
  });

  test('un fijo privado solo lo sincroniza quien lo ve', async () => {
    const id = await owned({ scope: 'partial', basis: 'equal', visibility: 'private' });
    await asOwner((tx) => tx`insert into public.recurring_shares (recurring_id, household_id, member_id, weight)
                             values (${id}, ${HH}, ${ANA_M!}, 1), (${id}, ${HH}, ${BETO_M!}, 1)`);
    await as(CARO, async (ctx) => expect(await sync(ctx)).toEqual({ created: 0, confirmed: 0 }));
    await as(BETO, async (ctx) => expect((await sync(ctx)).created).toBe(1));
  });
});

describe('syncRecurring: confirmación automática', () => {
  test('con fecha esperada hoy se confirma sola y crea el gasto', async () => {
    const id = await owned({ auto: true, rule: dayOf(TODAY) });
    await as(ANA, async (ctx) => {
      expect(await sync(ctx)).toEqual({ created: 1, confirmed: 1 });
      const [occ] = await allOccurrences(ctx.tx, id);
      expect(occ).toMatchObject({ expected_on: TODAY, status: 'confirmed' });
      const [row] = await expense(ctx.tx, (await ctx.tx`select id from public.recurring_occurrences where recurring_id = ${id}`)[0]!.id);
      expect(row).toMatchObject({ amount: '100000', purchased_on: TODAY, concept: 'Gas' });
    });
  });

  test('guardar un fijo automático cuya fecha es hoy ya lo confirma', async () => {
    await as(ANA, async (ctx) => {
      const created = await save(ctx, { autoConfirm: true, dateRule: dayOf(TODAY) });
      expect((await occurrences(ctx.tx, created.recurringId))[0]!.status).toBe('confirmed');
    });
  });

  test('con fecha futura, o sin ser automático, queda pendiente', async () => {
    const future = await owned({ auto: true });
    const manual = await owned({ auto: false, rule: dayOf(TODAY) });
    await as(ANA, async (ctx) => {
      expect(await sync(ctx)).toEqual({ created: 2, confirmed: 0 });
      expect((await allOccurrences(ctx.tx, future))[0]!.status).toBe('pending');
      expect((await allOccurrences(ctx.tx, manual))[0]!.status).toBe('pending');
    });
  });

  test('si una no puede confirmarse (medio archivado) queda pendiente y las demás se procesan', async () => {
    const broken = await owned({ auto: true, rule: dayOf(TODAY), method_id: CASH });
    const fine = await owned({ auto: true, rule: dayOf(TODAY), method_id: DEBIT });
    await asOwner((tx) => tx`update public.payment_methods set archived_at = now() where id = ${CASH}`);
    await as(ANA, async (ctx) => {
      expect(await sync(ctx)).toEqual({ created: 2, confirmed: 1 });
      expect((await allOccurrences(ctx.tx, broken))[0]!.status).toBe('pending');
      expect((await allOccurrences(ctx.tx, fine))[0]!.status).toBe('confirmed');
    });
  });

  test('"hoy" es el del hogar aunque el servidor ya esté en el día siguiente', async () => {
    const lateNow = new Date(`${addDays(TODAY, 1)}T02:00:00Z`); // 23:00 del día de hoy en Buenos Aires
    const today = await owned({ auto: true, rule: dayOf(TODAY) });
    const tomorrow = await owned({ auto: true, rule: dayOf(addDays(TODAY, 1)) });
    await as(ANA, async (ctx) => {
      expect(await sync(ctx)).toEqual({ created: 2, confirmed: 1 });
      expect((await allOccurrences(ctx.tx, today))[0]!.status).toBe('confirmed');
      expect((await allOccurrences(ctx.tx, tomorrow))[0]!.status).toBe('pending');
    }, lateNow);
  });
});

describe('monedas', () => {
  const fijoCurrency = async (tx: Tx, id: string) =>
    (await tx<{ c: string }[]>`select currency_code::text as c from public.recurring_expenses where id = ${id}`)[0]!.c;
  const occurrenceOf = async (tx: Tx, id: string) =>
    (await tx<{ id: string }[]>`select id from public.recurring_occurrences where recurring_id = ${id} and status = 'pending'`)[0]!.id;
  /** La moneda y el monto del gasto creado, y la moneda y la estimación del fijo después. */
  const outcome = async (tx: Tx, purchaseId: string, recurringId: string) => (await tx`
    select t.currency_code::text as currency, t.amount_minor::int as amount, r.currency_code::text as fijo, r.estimated_minor::int as estimated
      from public.transactions t, public.recurring_expenses r where t.purchase_id = ${purchaseId} and r.id = ${recurringId}`)[0]!;
  const home = (currency: string) => asOwner((tx) => tx`update public.households set currency_code = ${currency} where id = ${HH}`);
  // Empieza hoy y cae hoy: la ocurrencia existe y la automática se puede confirmar.
  const hoy = { dateRule: { kind: 'day_of_month', day: Number(TODAY.slice(8)) } };

  test('cambiar solo la moneda sube la versión: quien tenía abierto el de antes no la revierte', async () => {
    await expect(as(ANA, async (ctx) => {
      const created = await save(ctx, { currencyCode: 'USD' });
      const edited = await edit(ctx, created, { currencyCode: 'BRL' });
      expect(edited.version).toBeGreaterThan(created.version);
      return edit(ctx, created, { currencyCode: 'USD' });
    })).rejects.toMatchObject({ key: 'stale' });
  });

  test('nace en la del hogar o en la que se manda; una que no existe es bad_input', async () => {
    const got = await as(ANA, async (ctx) => [
      await fijoCurrency(ctx.tx, (await save(ctx)).recurringId),
      await fijoCurrency(ctx.tx, (await save(ctx, { currencyCode: 'USD' })).recurringId),
    ]);
    expect(got).toEqual(['ARS', 'USD']);
    expect(await failure(as(ANA, (ctx) => save(ctx, { currencyCode: 'XYZ' })))).toMatchObject({ key: 'bad_input' });
  });

  test('editar sin mandar moneda la conserva; mandándola, la cambia sin tocar lo ya confirmado', async () => {
    const got = await as(ANA, async (ctx) => {
      const created = await save(ctx, { currencyCode: 'USD', ...hoy });
      const done = await run(ctx, 'confirmOccurrence', { occurrenceId: await occurrenceOf(ctx.tx, created.recurringId) }) as { purchaseId: string };
      const edited = await edit(ctx, created, { concept: 'Otro', ...hoy });
      const kept = await fijoCurrency(ctx.tx, created.recurringId);
      await edit(ctx, edited, { currencyCode: 'BRL', ...hoy });
      return { kept, ...await outcome(ctx.tx, done.purchaseId, created.recurringId) };
    });
    expect(got).toMatchObject({ kept: 'USD', currency: 'USD', fijo: 'BRL' });
  });

  test('confirmar a mano usa la del fijo, aunque la predeterminada sea otra', async () => {
    const id = crypto.randomUUID();
    await kept(ANA, (ctx) => save(ctx, { id, currencyCode: 'USD', ...hoy }));
    await home('BRL');
    const got = await as(ANA, async (ctx) => {
      const done = await run(ctx, 'confirmOccurrence', { occurrenceId: await occurrenceOf(ctx.tx, id) }) as { purchaseId: string };
      return outcome(ctx.tx, done.purchaseId, id);
    });
    expect(got).toMatchObject({ currency: 'USD', amount: 100000 });
  });

  test('la confirmación automática usa la del fijo', async () => {
    const got = await as(ANA, async (ctx) => {
      const created = await save(ctx, { currencyCode: 'USD', autoConfirm: true, ...hoy });
      await run(ctx, 'syncRecurring', {});
      return (await ctx.tx`select t.currency_code::text as currency from public.recurring_occurrences o
                             join public.transactions t on t.id = o.transaction_id where o.recurring_id = ${created.recurringId}`)[0];
    });
    expect(got).toEqual({ currency: 'USD' });
  });

  test('confirmar con otra moneda cambia solo ese gasto', async () => {
    const got = await as(ANA, async (ctx) => {
      const created = await save(ctx, { currencyCode: 'USD', estimated: 1000, ...hoy });
      const done = await run(ctx, 'confirmOccurrence', {
        occurrenceId: await occurrenceOf(ctx.tx, created.recurringId), currencyCode: 'ARS', amount: 1400000,
      }) as { purchaseId: string };
      return outcome(ctx.tx, done.purchaseId, created.recurringId);
    });
    expect(got).toEqual({ currency: 'ARS', amount: 1400000, fijo: 'USD', estimated: 1000 });
  });

  test.each([
    ['con moneda y sin monto', { currencyCode: 'ARS' }],
    ['con otra moneda y "actualizar estimado"', { currencyCode: 'ARS', amount: 1400000, updateEstimate: true }],
  ])('confirmar %s es bad_input y no carga nada', async (_what, over) => {
    const id = crypto.randomUUID();
    await kept(ANA, (ctx) => save(ctx, { id, currencyCode: 'USD', ...hoy }));
    expect(await failure(as(ANA, async (ctx) => run(ctx, 'confirmOccurrence', { occurrenceId: await occurrenceOf(ctx.tx, id), ...over }))))
      .toMatchObject({ key: 'bad_input' });
    expect(await asOwner(async (tx) => (await tx`select count(*)::int as n from public.transactions`)[0]!.n)).toBe(0);
  });

  test('cambiar la moneda del fijo alcanza a lo pendiente y no a lo confirmado ni a lo salteado', async () => {
    const currencies = async (tx: Tx, id: string) =>
      (await tx`select status::text as status, currency_code::text as currency from public.recurring_occurrences where recurring_id = ${id}`)
        .map((r) => `${r.status} ${r.currency}`);
    const got = await as(ANA, async (ctx) => {
      const done = await save(ctx, { currencyCode: 'USD', ...hoy });
      await run(ctx, 'confirmOccurrence', { occurrenceId: await occurrenceOf(ctx.tx, done.recurringId) });
      const skipped = await save(ctx, { currencyCode: 'USD', ...hoy });
      await run(ctx, 'skipOccurrence', { occurrenceId: await occurrenceOf(ctx.tx, skipped.recurringId) });
      const pending = await save(ctx, { currencyCode: 'USD', ...hoy });
      for (const fijo of [done, skipped, pending]) await edit(ctx, fijo, { currencyCode: 'BRL', ...hoy });
      return [await currencies(ctx.tx, done.recurringId), await currencies(ctx.tx, skipped.recurringId), await currencies(ctx.tx, pending.recurringId)];
    });
    expect(got).toEqual([['confirmed USD'], ['skipped USD'], ['pending BRL']]);
  });
});

describe('fijo con reparto propio cuando sale un participante', () => {
  const occurrenceOf = async (tx: Tx, recurringId: string) =>
    (await tx<{ id: string }[]>`select id from public.recurring_occurrences where recurring_id = ${recurringId}`)[0]!.id;
  const sharesOf = (purchaseId: string) => asOwner((tx) => tx<{ memberId: string; amount: number }[]>`
    select s.member_id as "memberId", s.amount_minor::int as amount
      from public.transaction_shares s join public.transactions t on t.id = s.transaction_id
     where t.purchase_id = ${purchaseId} order by s.member_id`);

  test('en partes iguales: se confirma sin editar y reparte entre los activos que quedaron', async () => {
    const id = crypto.randomUUID();
    await kept(ANA, (ctx) => save(ctx, {
      id, estimated: 100_000, dateRule: dayOf(TODAY),
      split: { scope: 'partial', basis: 'equal', parts: [{ memberId: ANA_M!, value: 1 }, { memberId: BETO_M!, value: 1 }, { memberId: CARO_M!, value: 1 }] },
    }));
    await asOwner((tx) => tx`update public.household_members set status = 'inactive', split_weight = 0 where id = ${CARO_M!}`);

    const done = await kept(ANA, async (ctx) =>
      run(ctx, 'confirmOccurrence', { occurrenceId: await occurrenceOf(ctx.tx, id) }) as Promise<{ purchaseId: string }>);
    expect(await sharesOf(done.purchaseId)).toEqual([
      { memberId: ANA_M!, amount: 50_000 },
      { memberId: BETO_M!, amount: 50_000 },
    ]);
  });

  test('en porcentajes: redistribuye la parte de quien salió en proporción a los que quedan', async () => {
    const id = crypto.randomUUID();
    await kept(ANA, (ctx) => save(ctx, {
      id, estimated: 80_000, dateRule: dayOf(TODAY),
      split: {
        scope: 'partial', basis: 'percentage',
        parts: [{ memberId: ANA_M!, value: 5_000 }, { memberId: BETO_M!, value: 3_000 }, { memberId: CARO_M!, value: 2_000 }],
      },
    }));
    await asOwner((tx) => tx`update public.household_members set status = 'inactive', split_weight = 0 where id = ${CARO_M!}`);

    const done = await kept(ANA, async (ctx) =>
      run(ctx, 'confirmOccurrence', { occurrenceId: await occurrenceOf(ctx.tx, id) }) as Promise<{ purchaseId: string }>);
    // 50/(50+30) = 62,5 % -> 50.000; 30/(50+30) = 37,5 % -> 30.000
    expect(await sharesOf(done.purchaseId)).toEqual([
      { memberId: ANA_M!, amount: 50_000 },
      { memberId: BETO_M!, amount: 30_000 },
    ]);
  });

  test('un fijo automático con reparto propio también se confirma solo si alguien salió', async () => {
    const id = await owned({ auto: true, rule: dayOf(TODAY), scope: 'partial', basis: 'equal', estimated: 60_000 });
    await asOwner(async (tx) => {
      await tx`insert into public.recurring_shares (recurring_id, household_id, member_id, weight)
               values (${id}, ${HH}, ${ANA_M!}, 1), (${id}, ${HH}, ${CARO_M!}, 1)`;
      await tx`update public.household_members set status = 'inactive', split_weight = 0 where id = ${CARO_M!}`;
    });

    await as(ANA, async (ctx) => {
      expect(await sync(ctx)).toEqual({ created: 1, confirmed: 1 });
      const occId = await occurrenceOf(ctx.tx, id);
      const shares = await ctx.tx<{ memberId: string; amount: number }[]>`
        select s.member_id as "memberId", s.amount_minor::int as amount
          from public.transaction_shares s join public.transactions t on t.id = s.transaction_id
         where t.purchase_id = ${occId} order by s.member_id`;
      expect(shares).toEqual([{ memberId: ANA_M!, amount: 60_000 }]);
    });
  });

  test('si no queda ningún participante activo (personal de quien salió), sigue rechazando con split_invalid', async () => {
    const id = crypto.randomUUID();
    await kept(ANA, (ctx) => save(ctx, {
      id, estimated: 10_000, dateRule: dayOf(TODAY),
      split: { scope: 'personal', memberId: CARO_M! },
    }));
    await asOwner((tx) => tx`update public.household_members set status = 'inactive', split_weight = 0 where id = ${CARO_M!}`);

    expect(await failure(as(ANA, async (ctx) => run(ctx, 'confirmOccurrence', { occurrenceId: await occurrenceOf(ctx.tx, id) }))))
      .toEqual({ key: 'rule', reason: 'split_invalid' });
  });
});

// ---------------------------------------------------------------------------------------------
// Borrar: lógico. Sale de la lista y no se repite; lo cargado queda
// ---------------------------------------------------------------------------------------------
const remove = (ctx: Ctx, id: string, version = 1) => run(ctx, 'deleteRecurring', { id, version });
const mark = (tx: Tx, id: string) => tx<{ deleted: boolean; by: string | null }[]>`
  select deleted_at is not null as deleted, deleted_by_member_id as by from public.recurring_expenses where id = ${id}`;
/** Una ocurrencia más de un fijo, en un período anterior. */
async function pastOccurrence(recurringId: string): Promise<string> {
  const id = crypto.randomUUID();
  await asOwner(async (tx) => {
    await tx`insert into public.billing_cycles (id, household_id, seq, starts_on, ends_on)
             values (${C_PAST}, ${HH}, -1, current_date - 40, current_date - 11) on conflict (id) do nothing`;
    await tx`insert into public.recurring_occurrences (id, household_id, recurring_id, cycle_id, expected_on, estimated_minor)
             values (${id}, ${HH}, ${recurringId}, ${C_PAST}, current_date - 20, 100000)`;
  });
  return id;
}

describe('deleteRecurring', () => {
  test('lo marca borrado, saltea lo pendiente de cualquier período y deja lo confirmado con su gasto', async () => {
    const { recurringId, occurrenceId } = await withOccurrence();
    const past = await pastOccurrence(recurringId);
    await as(ANA, async (ctx) => {
      await confirm(ctx, occurrenceId);
      const [row] = await ctx.tx<{ version: number }[]>`select version from public.recurring_expenses where id = ${recurringId}`;
      expect(await remove(ctx, recurringId, row!.version)).toBeNull();
      expect((await mark(ctx.tx, recurringId))[0]).toEqual({ deleted: true, by: ANA_M });
      expect((await occurrenceRow(ctx.tx, past))[0]!.status).toBe('skipped');
      expect((await occurrenceRow(ctx.tx, occurrenceId))[0]).toMatchObject({ status: 'confirmed' });
      expect(await expense(ctx.tx, occurrenceId)).toHaveLength(1);
    });
  });

  test('borrar dos veces no falla', async () => {
    const id = await owned();
    await as(ANA, async (ctx) => {
      expect(await remove(ctx, id)).toBeNull();
      expect(await remove(ctx, id)).toBeNull();
    });
  });

  test('si alguien lo cambió antes, stale; uno que no existe, not_found', async () => {
    const id = await owned();
    await as(ANA, async (ctx) => expect(await failure(remove(ctx, id, 7))).toEqual({ key: 'stale' }));
    await as(ANA, async (ctx) => expect(await failure(remove(ctx, crypto.randomUUID()))).toEqual({ key: 'not_found' }));
  });

  test('un miembro común no borra el fijo de otro; uno terminado se borra', async () => {
    const other = await owned();
    await as(CARO, async (ctx) => expect(await failure(remove(ctx, other))).toEqual({ key: 'no_permission' }));
    const ended = await owned({ starts_on: addDays(TODAY, -40), ends_on: addDays(TODAY, -10) });
    await as(ANA, async (ctx) => {
      expect(await remove(ctx, ended)).toBeNull();
      expect((await mark(ctx.tx, ended))[0]!.deleted).toBe(true);
    });
  });

  test('borrado, sincronizar no le crea ocurrencias ni confirma el automático de hoy', async () => {
    const without = await owned({ rule: dayOf(TODAY), auto: true });
    const withOne = await owned({ rule: dayOf(TODAY), auto: true });
    const pendingId = await pastOccurrence(withOne);
    await as(ANA, async (ctx) => {
      await remove(ctx, without);
      await remove(ctx, withOne);
      expect(await sync(ctx)).toEqual({ created: 0, confirmed: 0 });
      expect(await allOccurrences(ctx.tx, without)).toEqual([]);
      expect((await occurrenceRow(ctx.tx, pendingId))[0]!.status).toBe('skipped');
    });
  });

  test('desde una pantalla vieja, editarlo es not_found y confirmar su pendiente dice que ya se salteó', async () => {
    const { recurringId, occurrenceId } = await withOccurrence();
    await as(ANA, async (ctx) => {
      await remove(ctx, recurringId);
      expect(await failure(edit(ctx, { recurringId, version: 1 }))).toEqual({ key: 'not_found' });
    });
    await as(ANA, async (ctx) => {
      await remove(ctx, recurringId);
      expect(await failure(confirm(ctx, occurrenceId))).toEqual(rule('occurrence_done'));
    });
  });
});
