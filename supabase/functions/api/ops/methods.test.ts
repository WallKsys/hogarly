// Lo de 140_payment_methods, 180_own_payment_methods y 200_review_fixes que hacían las funciones
// SQL, ahora como operaciones; además, las ediciones a la vez (versión) y que un miembro común no
// edita lo ajeno aunque la base, que solo cuida el límite del hogar, lo dejaría.
import { addDays, todayIn } from '@/domain/dateRule.ts';
import type { Ctx } from '../db.ts';
import { toFailure } from '../errors.ts';
import { ANA, asMember, asOwner, BETO, seedHome, ZOE } from '../test/harness.ts';
import { parseCall, runCall } from './index.ts';

beforeEach(() => seedHome());

const NOW = new Date();
const TODAY = todayIn('America/Argentina/Buenos_Aires', NOW);
const run = async (ctx: Ctx, op: string, input: unknown) => runCall(ctx, parseCall({ op, input }));
const call = (userId: string, op: string, input: unknown) => asMember(userId, (ctx) => run(ctx, op, input), { now: NOW });
const as = <T>(userId: string, work: (ctx: Ctx) => Promise<T>) => asMember(userId, work, { now: NOW });
const failure = (promise: Promise<unknown>) => promise.then(
  () => { throw new Error('se esperaba un error'); },
  (e: unknown) => toFailure(e).error,
);
const fails = (ctx: Ctx, op: string, input: unknown) => failure(run(ctx, op, input));

const m = (k: string) => `${k}000000-0000-0000-0000-000000000000`;
const [ana, beto, caro, abuela, fondo, zoe] = ['1a', '1b', '1c', '1d', '1e', '2f'].map(m) as [string, string, string, string, string, string];
const VISA = m('da'); // el de seedHome: sin pagador, como el efectivo
const [C0, C1] = [m('c0'), m('c1')];

type Draft = Record<string, unknown>;
const draft = (over: Draft = {}): Draft => ({
  name: 'Visa banco', payerId: ana, splitMode: 'household_rule', assignedId: null, installments: true,
  closing: { kind: 'day_of_month', day: 20 }, due: { kind: 'day_of_month', day: 5 },
  firstClosesOn: addDays(TODAY, 3), firstCycleOffset: 0, ...over,
});
const debit = (over: Draft = {}) => draft({ closing: null, due: null, firstClosesOn: null, firstCycleOffset: null, installments: false, ...over });

const create = async (ctx: Ctx, over: Draft = {}) => ((await run(ctx, 'savePaymentMethod', draft(over))) as { methodId: string }).methodId;
const versionOf = async ({ tx }: Ctx, table: 'payment_methods' | 'payment_cards', id: string) =>
  (await tx`select version from ${tx(`public.${table}`)} where id = ${id}`)[0]!.version as number;
/** Edita con la versión de ahora, como una pantalla recién abierta. */
const edit = async (ctx: Ctx, id: string, over: Draft = {}) =>
  run(ctx, 'savePaymentMethod', { ...draft({ firstClosesOn: null, firstCycleOffset: null }), id, version: await versionOf(ctx, 'payment_methods', id), ...over });
const card = (methodId: string, holderId: string, over: Draft = {}) =>
  ({ methodId, holderId, label: null, splitMode: null, assignedId: null, ...over });
const saveCard = async (ctx: Ctx, methodId: string, holderId: string, over: Draft = {}) =>
  ((await run(ctx, 'saveCard', card(methodId, holderId, over))) as { cardId: string }).cardId;
const editCard = async (ctx: Ctx, id: string, methodId: string, holderId: string, over: Draft = {}) =>
  run(ctx, 'saveCard', { ...card(methodId, holderId, over), id, version: await versionOf(ctx, 'payment_cards', id) });

const statements = ({ tx }: Ctx, methodId: string) => tx`
  select s.cycle_id as cycle, s.closes_on::text as closes, s.due_on::text as due, s.status::text as status
    from public.card_statements s join public.billing_cycles c on c.id = s.cycle_id
   where s.payment_method_id = ${methodId} order by c.seq`;

describe('savePaymentMethod: validaciones', () => {
  beforeEach(() => asOwner((tx) => tx`update public.household_members set status = 'inactive', split_weight = 0 where id = ${caro}`));

  test.each([
    ['un pagador que ya no está', { payerId: caro }, { key: 'rule', reason: 'integrity' }],
    ['un pagador de otro hogar', { payerId: zoe }, { key: 'not_found' }],
    ['asignado sin ese modo', { assignedId: beto }, { key: 'rule', reason: 'integrity' }],
    ['el fondo no consume', { splitMode: 'assigned_to_member', assignedId: fondo }, { key: 'rule', reason: 'integrity' }],
    ['el efectivo no tiene cierre', { payerId: null }, { key: 'rule', reason: 'needs_payer' }],
    ['con cierre hace falta la primera fecha', { firstClosesOn: null }, { key: 'rule', reason: 'first_closing_missing' }],
    ['un medio inexistente', { id: m('ff'), version: 1 }, { key: 'not_found' }],
    ['repetir el pedido no lo duplica', { name: ' visa ' }, { key: 'already_exists' }],
  ])('%s', async (_what, over, expected) => {
    expect(await failure(call(ANA, 'savePaymentMethod', draft(over)))).toEqual(expected);
  });

  test.each([
    ['un cierre sin vencimiento', { due: null }],
    ['un período lejano para el primero', { firstCycleOffset: 9 }],
    ['sin nombre', { name: '  ' }],
    ['una versión sin medio', { version: 1 }],
    ['un medio sin versión', { id: VISA }],
  ])('%s es bad_input', async (_what, over) => {
    expect(await failure(call(ANA, 'savePaymentMethod', draft(over)))).toEqual({ key: 'bad_input' });
  });

  test('nada quedó a medias', async () => {
    const count = await as(ANA, async (ctx) => {
      await fails(ctx, 'savePaymentMethod', draft({ payerId: null }));
      return (await ctx.tx`select count(*)::int as n from public.payment_methods`)[0]!.n;
    });
    expect(count).toBe(1);
  });
});

describe('savePaymentMethod: crear', () => {
  test('la cuenta con su primer resumen, en el período del cierre', async () => {
    const [method, saved] = await as(ANA, async (ctx) => {
      const result = await run(ctx, 'savePaymentMethod', draft({ name: ' Visa banco ' })) as { methodId: string; version: number };
      expect(result.version).toBe(1);
      const [row] = await ctx.tx`select name, allows_installments, payer_member_id from public.payment_methods where id = ${result.methodId}`;
      return [row, await statements(ctx, result.methodId)];
    });
    expect(method).toEqual({ name: 'Visa banco', allows_installments: true, payer_member_id: ana });
    expect(saved).toEqual([{ cycle: C0, closes: addDays(TODAY, 3), due: expect.stringMatching(/-05$/), status: 'estimated' }]);
    expect(saved[0]!.due > saved[0]!.closes).toBe(true);
  });

  test('el primero puede caer en el período siguiente', async () => {
    const saved = await as(ANA, async (ctx) => statements(ctx, await create(ctx, { firstCycleOffset: 1 })));
    expect(saved.map((s) => s.cycle)).toEqual([C1]);
  });

  test('con fechas a mano, el primer vencimiento se estima a 10 días', async () => {
    const saved = await as(ANA, async (ctx) => statements(ctx, await create(ctx, { closing: { kind: 'manual' }, due: { kind: 'manual' } })));
    expect(saved[0]).toMatchObject({ closes: addDays(TODAY, 3), due: addDays(TODAY, 13) });
  });

  test('sin cierre no tiene resúmenes; de quien la usa y del fondo, también', async () => {
    const counts = await as(ANA, async (ctx) => {
      const ids = [
        await create(ctx, debit({ name: 'Débito' })),
        await create(ctx, debit({ name: 'Quien la usa', splitMode: 'assigned_to_member' })),
        await create(ctx, debit({ name: 'Conjunta', payerId: fondo })),
      ];
      return Promise.all(ids.map(async (id) => (await statements(ctx, id)).length));
    });
    expect(counts).toEqual([0, 0, 0]);
  });
});

describe('savePaymentMethod: editar', () => {
  /** Visa banco con su primer resumen confirmado y otro estimado en el período siguiente. */
  async function withTwoStatements(ctx: Ctx): Promise<string> {
    const id = await create(ctx);
    await ctx.tx`update public.card_statements set status = 'confirmed' where payment_method_id = ${id}`;
    await ctx.tx`insert into public.card_statements (household_id, payment_method_id, cycle_id, closes_on, due_on)
                 values (${m('10')}, ${id}, ${C1}, ${addDays(TODAY, 33)}, ${addDays(TODAY, 48)})`;
    return id;
  }

  test('cambiar el cierre no toca el confirmado y vuelve a fechar el estimado, en su período', async () => {
    const [before, after] = await as(ANA, async (ctx) => {
      const id = await withTwoStatements(ctx);
      const first = await statements(ctx, id);
      await edit(ctx, id, { name: 'Visa propia', closing: { kind: 'day_of_month', day: 12 } });
      return [first, await statements(ctx, id)];
    });
    expect(after[0]).toEqual(before[0]);
    expect(after[1]).toMatchObject({ cycle: C1, closes: expect.stringMatching(/-12$/), status: 'estimated' });
    expect(Date.parse(after[1]!.closes) - Date.parse(before[0]!.closes)).toBeGreaterThanOrEqual(15 * 86_400_000);
  });

  test('sin cierre se van los estimados y queda el confirmado; al volver sigue desde el confirmado', async () => {
    const [left, back] = await as(ANA, async (ctx) => {
      const id = await withTwoStatements(ctx);
      await edit(ctx, id, { closing: null, due: null });
      const remaining = await statements(ctx, id);
      await edit(ctx, id);
      return [remaining, await statements(ctx, id)];
    });
    expect(left.map((s) => s.status)).toEqual(['confirmed']);
    expect(back).toEqual(left);
  });

  test('a uno sin resúmenes se le agrega cierre y crea el primero; sin pagador no', async () => {
    const [saved, noPayer] = await as(ANA, async (ctx) => {
      const id = await create(ctx, debit({ name: 'Débito' }));
      await edit(ctx, id, { name: 'Débito', firstClosesOn: addDays(TODAY, 5), firstCycleOffset: 0 });
      return [await statements(ctx, id), await fails(ctx, 'savePaymentMethod', {
        ...draft({ name: 'Débito', payerId: null, firstClosesOn: null, firstCycleOffset: null }), id, version: await versionOf(ctx, 'payment_methods', id),
      })];
    });
    expect(saved.map((s) => s.closes)).toEqual([addDays(TODAY, 5)]);
    expect(noPayer).toEqual({ key: 'rule', reason: 'needs_payer' });
  });

  test('renombrar un medio con el nombre de otro no se puede; cambiar las mayúsculas del propio, sí', async () => {
    await as(ANA, async (ctx) => {
      const uno = await create(ctx, debit({ name: 'Banco Uno' }));
      const dos = await create(ctx, debit({ name: 'Banco Dos' }));
      expect(await failure(edit(ctx, dos, debit({ name: ' banco uno ' })))).toEqual({ key: 'already_exists' });
      await expect(edit(ctx, uno, debit({ name: 'BANCO UNO' }))).resolves.toMatchObject({ methodId: uno });
    });
  });

  test('el nombre de uno archivado queda libre', async () => {
    await as(ANA, async (ctx) => {
      const dos = await create(ctx, debit({ name: 'Banco Dos' }));
      await run(ctx, 'archivePaymentMethod', { id: dos });
      const amex = await create(ctx, debit({ name: 'Amex' }));
      await expect(edit(ctx, amex, debit({ name: 'Banco Dos' }))).resolves.toMatchObject({ methodId: amex });
    });
  });
});

describe('ediciones a la vez', () => {
  test('dos ediciones con la misma versión: la segunda es stale y queda la primera', async () => {
    const [second, name, version] = await as(ANA, async (ctx) => {
      const id = await create(ctx, debit({ name: 'Débito' }));
      const opened = await versionOf(ctx, 'payment_methods', id);
      const first = await run(ctx, 'savePaymentMethod', { ...debit({ name: 'Uno' }), id, version: opened });
      expect(first).toEqual({ methodId: id, version: opened + 1 });
      const stale = await fails(ctx, 'savePaymentMethod', { ...debit({ name: 'Dos' }), id, version: opened });
      const [row] = await ctx.tx`select name, version from public.payment_methods where id = ${id}`;
      return [stale, row!.name, row!.version];
    });
    expect(second).toEqual({ key: 'stale' });
    expect(name).toBe('Uno');
    expect(version).toBe(2);
  });

  test('guardar sin cambios no cambia la versión', async () => {
    await as(ANA, async (ctx) => {
      const id = await create(ctx, debit({ name: 'Débito' }));
      await expect(run(ctx, 'savePaymentMethod', { ...debit({ name: 'Débito' }), id, version: 1 })).resolves.toEqual({ methodId: id, version: 1 });
    });
  });

  test('lo mismo con una tarjeta', async () => {
    await as(ANA, async (ctx) => {
      const id = await create(ctx);
      const cardId = await saveCard(ctx, id, beto, { label: 'Adicional' });
      expect(await run(ctx, 'saveCard', { ...card(id, beto, { label: 'Una' }), id: cardId, version: 1 })).toEqual({ cardId, version: 2 });
      expect(await fails(ctx, 'saveCard', { ...card(id, beto, { label: 'Otra' }), id: cardId, version: 1 })).toEqual({ key: 'stale' });
    });
  });
});

describe('quién administra cada medio (180_own_payment_methods)', () => {
  // La abuela, sin la app, queda a cargo de Beto; el fondo sigue a cargo de Ana.
  beforeEach(() => asOwner((tx) => tx`update public.household_members set guardian_member_id = ${beto} where id = ${abuela}`));

  test('un miembro crea el que paga él o alguien a su cargo, con su primer resumen', async () => {
    const counts = await as(BETO, async (ctx) => {
      const own = await create(ctx, { name: 'De Beto', payerId: beto });
      const ward = await create(ctx, { name: 'De la abuela', payerId: abuela });
      return [(await statements(ctx, own)).length, (await statements(ctx, ward)).length];
    });
    expect(counts).toEqual([1, 1]);
  });

  test.each([
    ['no pone a otro a pagar', { payerId: ana }],
    ['ni a un fondo a cargo de otro', { payerId: fondo }],
    ['ni a alguien de otro hogar', { payerId: zoe }],
    ['ni crea efectivo', { payerId: null, closing: null, due: null, firstClosesOn: null, firstCycleOffset: null }],
  ])('%s', async (_what, over) => {
    expect(await failure(call(BETO, 'savePaymentMethod', draft({ name: 'X', ...over })))).toEqual({ key: 'no_permission' });
  });

  test('edita el suyo, lo pasa a alguien a su cargo y vuelve; no se lo pasa a otro ni lo deja sin pagador', async () => {
    await as(BETO, async (ctx) => {
      const id = await create(ctx, { name: 'De Beto', payerId: beto });
      await expect(edit(ctx, id, { name: 'Visa de Beto', payerId: beto })).resolves.toMatchObject({ methodId: id });
      await expect(edit(ctx, id, { name: 'Visa de Beto', payerId: abuela })).resolves.toMatchObject({ methodId: id });
      await expect(edit(ctx, id, { name: 'Visa de Beto', payerId: beto })).resolves.toMatchObject({ methodId: id });
      expect(await failure(edit(ctx, id, { name: 'Visa de Beto', payerId: ana }))).toEqual({ key: 'no_permission' });
      expect(await failure(edit(ctx, id, debit({ name: 'Visa de Beto', payerId: null })))).toEqual({ key: 'no_permission' });
    });
  });

  test('un miembro común no edita el medio de otro, aunque la base lo dejaría', async () => {
    await asOwner((tx) => tx`insert into public.payment_methods (id, household_id, name, payer_member_id) values (${m('db')}, ${m('10')}, 'De Ana', ${ana})`);
    const [byOp, cash, byHand] = await as(BETO, async (ctx) => [
      await fails(ctx, 'savePaymentMethod', { ...debit({ name: 'Mía', payerId: beto }), id: m('db'), version: 1 }),
      await fails(ctx, 'savePaymentMethod', { ...debit({ name: 'Mío', payerId: beto }), id: VISA, version: 1 }),
      // La base solo cuida el límite del hogar: los roles los decide la operación.
      (await ctx.tx`update public.payment_methods set name = 'Mía' where id = ${m('db')}`).count,
    ]);
    expect(byOp).toEqual({ key: 'no_permission' });
    expect(cash).toEqual({ key: 'no_permission' });
    expect(byHand).toBe(1);
  });

  test('quien administra sigue pudiendo con todos', async () => {
    const ward = await asOwner(async (tx) => {
      await tx`insert into public.payment_methods (id, household_id, name, payer_member_id) values (${m('db')}, ${m('10')}, 'De la abuela', ${abuela})`;
      return m('db');
    });
    await expect(call(ANA, 'savePaymentMethod', { ...debit({ name: 'De la abuela', payerId: abuela }), id: ward, version: 1 }))
      .resolves.toEqual({ methodId: ward, version: 1 });
  });

  test('tarjetas: agrega y cambia adicionales del suyo; no toca las de la cuenta de otro', async () => {
    const anas = { id: m('db'), card: m('e1') };
    await asOwner(async (tx) => {
      await tx`insert into public.payment_methods (id, household_id, name, payer_member_id) values (${anas.id}, ${m('10')}, 'De Ana', ${ana})`;
      await tx`insert into public.payment_cards (id, household_id, payment_method_id, holder_member_id, label)
               values (${anas.card}, ${m('10')}, ${anas.id}, ${beto}, 'Adicional de Beto')`;
    });
    await as(BETO, async (ctx) => {
      const own = await create(ctx, { name: 'De Beto', payerId: beto });
      const extra = await saveCard(ctx, own, ana, { label: 'Adicional' });
      await expect(editCard(ctx, extra, own, ana, { label: 'De Ana' })).resolves.toMatchObject({ cardId: extra });
      expect(await fails(ctx, 'saveCard', card(anas.id, beto, { label: 'Otra' }))).toEqual({ key: 'no_permission' });
      expect(await failure(editCard(ctx, anas.card, anas.id, beto, { label: 'Otra' }))).toEqual({ key: 'no_permission' });
      expect(await fails(ctx, 'archiveCard', { id: anas.card })).toEqual({ key: 'no_permission' });
      await expect(run(ctx, 'archiveCard', { id: extra })).resolves.toBeNull();
    });
  });

  test('archivar: el suyo sí; el de otro o el efectivo no; otro hogar no llega', async () => {
    await asOwner((tx) => tx`insert into public.payment_methods (id, household_id, name, payer_member_id) values (${m('db')}, ${m('10')}, 'De Ana', ${ana})`);
    await as(BETO, async (ctx) => {
      expect(await fails(ctx, 'archivePaymentMethod', { id: m('db') })).toEqual({ key: 'no_permission' });
      expect(await fails(ctx, 'archivePaymentMethod', { id: VISA })).toEqual({ key: 'no_permission' });
      const own = await create(ctx, { name: 'De Beto', payerId: beto });
      await expect(run(ctx, 'archivePaymentMethod', { id: own })).resolves.toBeNull();
    });
    expect(await failure(call(ZOE, 'archivePaymentMethod', { id: m('db') }))).toEqual({ key: 'not_found' });
  });
});

describe('tarjetas (140 y 200)', () => {
  beforeEach(() => asOwner((tx) => tx`update public.household_members set status = 'inactive', split_weight = 0 where id = ${caro}`));

  test.each([
    ['de un medio inexistente', (_id: string) => card(m('ff'), beto), { key: 'not_found' }],
    ['de alguien de otro hogar', (id: string) => card(id, zoe), { key: 'not_found' }],
    ['de alguien que ya no está', (id: string) => card(id, caro), { key: 'rule', reason: 'integrity' }],
    ['del fondo, que no la usa', (id: string) => card(id, fondo), { key: 'rule', reason: 'integrity' }],
    ['asignada sin ese modo', (id: string) => card(id, beto, { splitMode: 'household_rule', assignedId: beto }), { key: 'rule', reason: 'integrity' }],
  ])('no se crea una tarjeta %s', async (_what, input, expected) => {
    expect(await as(ANA, async (ctx) => fails(ctx, 'saveCard', input(await create(ctx))))).toEqual(expected);
  });

  test('crea, cambia (no de medio) y no repite; otra con otro nombre, sí', async () => {
    const labels = await as(ANA, async (ctx) => {
      const visa = await create(ctx);
      const deb = await create(ctx, debit({ name: 'Débito' }));
      const id = await saveCard(ctx, visa, beto, { label: ' Adicional ' });
      expect((await ctx.tx`select label from public.payment_cards where id = ${id}`)[0]!.label).toBe('Adicional');
      await editCard(ctx, id, visa, ana, { label: 'Mía', splitMode: 'ask_always' });
      expect(await failure(editCard(ctx, id, deb, ana, { label: 'Mía' }))).toEqual({ key: 'bad_input' });
      expect(await fails(ctx, 'saveCard', card(visa, ana, { label: 'mía' }))).toEqual({ key: 'already_exists' });
      await saveCard(ctx, visa, ana, { label: 'Vieja' });
      return ctx.tx`select label, holder_member_id as holder, split_mode::text as mode from public.payment_cards order by label`;
    });
    expect(labels).toEqual([{ label: 'Mía', holder: ana, mode: 'ask_always' }, { label: 'Vieja', holder: ana, mode: null }]);
  });

  test('renombrar una como otra del mismo titular no; con otro titular, sí; cambiar mayúsculas, sí', async () => {
    await as(ANA, async (ctx) => {
      const visa = await create(ctx, debit({ name: 'Banco Uno' }));
      const titular = await saveCard(ctx, visa, ana, { label: 'Titular' });
      const otra = await saveCard(ctx, visa, ana, { label: 'Otra' });
      expect(await failure(editCard(ctx, otra, visa, ana, { label: 'titular' }))).toEqual({ key: 'already_exists' });
      await expect(editCard(ctx, otra, visa, beto, { label: 'Titular' })).resolves.toMatchObject({ cardId: otra });
      expect(await failure(editCard(ctx, otra, visa, ana, { label: 'Titular' }))).toEqual({ key: 'already_exists' });
      await expect(editCard(ctx, titular, visa, ana, { label: 'TITULAR' })).resolves.toMatchObject({ cardId: titular });
    });
  });

  test('una se archiva sola, sin tocar las demás; un miembro común sin el medio no, otro hogar no llega', async () => {
    const ids = { visa: m('db'), mia: m('e1'), vieja: m('e2') };
    await asOwner(async (tx) => {
      await tx`insert into public.payment_methods (id, household_id, name, payer_member_id) values (${ids.visa}, ${m('10')}, 'Visa banco', ${ana})`;
      await tx`insert into public.payment_cards (id, household_id, payment_method_id, holder_member_id, label) values
               (${ids.mia}, ${m('10')}, ${ids.visa}, ${ana}, 'Mía'), (${ids.vieja}, ${m('10')}, ${ids.visa}, ${ana}, 'Vieja')`;
    });
    expect(await failure(call(BETO, 'archiveCard', { id: ids.vieja }))).toEqual({ key: 'no_permission' });
    expect(await failure(call(ZOE, 'archiveCard', { id: ids.vieja }))).toEqual({ key: 'not_found' });
    const active = await as(ANA, async (ctx) => {
      await run(ctx, 'archiveCard', { id: ids.vieja });
      return (await ctx.tx`select label from public.payment_cards where archived_at is null`).map((r) => r.label);
    });
    expect(active).toEqual(['Mía']);
  });
});

describe('archivar un medio', () => {
  test('con sus tarjetas, sin borrar; después no se edita ni se le agregan tarjetas', async () => {
    await as(ANA, async (ctx) => {
      const visa = await create(ctx);
      const cardId = await saveCard(ctx, visa, beto, { label: 'Adicional' });
      await run(ctx, 'archivePaymentMethod', { id: visa });
      const [row] = await ctx.tx`select (select archived_at is not null from public.payment_methods where id = ${visa}) as method,
                                        (select archived_at is not null from public.payment_cards where id = ${cardId}) as card`;
      expect(row).toEqual({ method: true, card: true });
      expect(await failure(edit(ctx, visa))).toEqual({ key: 'rule', reason: 'archived' });
      expect(await fails(ctx, 'saveCard', card(visa, beto, { label: 'Otra' }))).toEqual({ key: 'rule', reason: 'archived' });
      expect(await failure(editCard(ctx, cardId, visa, beto, { label: 'Otra' }))).toEqual({ key: 'rule', reason: 'archived' });
    });
  });

  test('otro hogar no lo archiva', async () => {
    expect(await failure(call(ZOE, 'archivePaymentMethod', { id: VISA }))).toEqual({ key: 'not_found' });
  });
});
