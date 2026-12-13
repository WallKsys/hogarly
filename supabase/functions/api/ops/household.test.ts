// Lo de 90_create_household, 130_period_and_categories y 200_review_fixes que hacían las funciones
// SQL, ahora como operaciones. Los permisos de funciones siguen en pgTAP.
import type { Ctx } from '../db.ts';
import { toFailure } from '../errors.ts';
import { ANA, asMember, asOwner, BETO, NOBODY, seedHome, ZOE } from '../test/harness.ts';
import { parseCall, runCall } from './index.ts';

beforeEach(() => seedHome());

const run = (ctx: Ctx, op: string, input: unknown) => runCall(ctx, parseCall({ op, input }));
const call = (userId: string, op: string, input: unknown, now?: Date) =>
  asMember(userId, (ctx) => run(ctx, op, input), { now });
const failure = (promise: Promise<unknown>) => promise.then(
  () => { throw new Error('se esperaba un error'); },
  (e: unknown) => toFailure(e).error,
);

const CASA = '10000000-0000-0000-0000-000000000000';
const OTRA = '20000000-0000-0000-0000-000000000000';
const NUEVA = '00000000-0000-0000-0000-0000000000e1';
const HOGAR = 'e1e1e1e1-0000-4000-8000-000000000001';
// 23:30 del 24 de diciembre en Buenos Aires; en UTC ya es el 25.
const NOCHEBUENA = new Date('2026-12-25T02:30:00Z');

const hogar = {
  id: HOGAR, name: ' Casa ', currencyCode: 'ARS', currencyExponent: 2, timeZone: 'America/Argentina/Buenos_Aires',
  periodRule: { kind: 'day_of_month', day: 25 }, defaultVisibility: 'private', splitBasis: 'equal', displayName: 'Ana',
  myWeight: 1, unconnected: [{ displayName: 'Abuela', splitWeight: 0 }], categories: ['Comida', 'Casa', 'Otros'],
  cashName: 'Efectivo',
};

const addUser = (id: string) => asOwner((tx) => tx`insert into auth.users (id, email) values (${id}, ${`${id}@example.test`})`);

/** Lo que ve quien llama de su hogar, resumido. */
async function snapshot({ tx }: Ctx) {
  const [home] = await tx`select id, name, time_zone, default_visibility::text, settlement_enabled, card_counting::text, period_rule
                           from public.households`;
  const members = await tx`select user_id, display_name, role::text, visibility::text, guardian_member_id, split_weight::float as weight
                            from public.household_members order by user_id is null, display_name`;
  const categories = await tx`select name from public.categories order by name`;
  const methods = await tx`select name, payer_member_id, default_split_mode::text, allows_installments from public.payment_methods`;
  const cycles = await tx`select seq, starts_on::text, ends_on::text from public.billing_cycles order by seq`;
  return { home, members, categories: categories.map((c) => c.name), methods, cycles };
}

describe('createHousehold', () => {
  beforeEach(() => addUser(NUEVA));

  test('crea el hogar con su administradora, los sin conexión, categorías, efectivo y el período de hoy del hogar', async () => {
    const seen = await asMember(NUEVA, async (ctx) => {
      expect(await run(ctx, 'createHousehold', hogar)).toEqual({ householdId: HOGAR });
      return snapshot(ctx);
    }, { now: NOCHEBUENA });
    expect(seen.home).toMatchObject({ id: HOGAR, name: 'Casa', time_zone: 'America/Argentina/Buenos_Aires' });
    const [me, abuela] = seen.members;
    expect(me).toMatchObject({ user_id: NUEVA, display_name: 'Ana', role: 'admin', visibility: 'private', weight: 1 });
    expect(abuela).toMatchObject({ user_id: null, display_name: 'Abuela', role: 'member', visibility: 'open', weight: 0 });
    expect(abuela!.guardian_member_id).toEqual(expect.any(String));
    expect(seen.categories).toEqual(['Casa', 'Comida', 'Otros']);
    expect(seen.methods).toEqual([{ name: 'Efectivo', payer_member_id: null, default_split_mode: 'household_rule', allows_installments: false }]);
    // El 24 en Buenos Aires, aunque en UTC ya sea el 25: el período que termina ese día.
    expect(seen.cycles).toEqual([{ seq: 0, starts_on: '2026-11-25', ends_on: '2026-12-24' }]);
  });

  test('el responsable de los sin conexión es quien crea el hogar', async () => {
    const ok = await asMember(NUEVA, async (ctx) => {
      await run(ctx, 'createHousehold', hogar);
      const [row] = await ctx.tx`select a.guardian_member_id = m.id as ok from public.household_members a, public.household_members m
                                  where a.display_name = 'Abuela' and m.user_id = ${NUEVA}`;
      return row?.ok;
    });
    expect(ok).toBe(true);
  });

  test('el mismo id otra vez (respuesta perdida) devuelve el mismo hogar, sin duplicar nada', async () => {
    const [first, second] = await asMember(NUEVA, async (ctx) => {
      await run(ctx, 'createHousehold', hogar);
      const before = await snapshot(ctx);
      expect(await run(ctx, 'createHousehold', hogar)).toEqual({ householdId: HOGAR });
      return [before, await snapshot(ctx)];
    });
    expect(second).toEqual(first);
  });

  test('con hogar es already_exists', async () => {
    expect(await failure(call(ANA, 'createHousehold', hogar))).toEqual({ key: 'already_exists' });
    const homes = await asMember(ANA, ({ tx }) => tx`select id from public.households`);
    expect(homes.map((h) => h.id)).toEqual([CASA]);
  });

  test('un id que ya es de otro hogar es already_exists', async () => {
    expect(await failure(call(NUEVA, 'createHousehold', { ...hogar, id: OTRA }))).toEqual({ key: 'already_exists' });
  });

  test('una zona horaria que no existe es bad_input', async () => {
    expect(await failure(call(NUEVA, 'createHousehold', { ...hogar, timeZone: 'Marte/Olimpo' }))).toEqual({ key: 'bad_input' });
  });

  test.each([
    ['un período a mano', { periodRule: { kind: 'manual' } }],
    ['un día que no existe', { periodRule: { kind: 'day_of_month', day: 40 } }],
    ['los sin conexión que no son una lista', { unconnected: { displayName: 'x', splitWeight: 0 } }],
    ['un id que no es un uuid', { id: 'casa' }],
    ['un campo de más', { userId: ANA }],
  ])('%s es bad_input', async (_what, change) => {
    expect(await failure(call(NUEVA, 'createHousehold', { ...hogar, ...change }))).toEqual({ key: 'bad_input' });
  });

  test.each([
    ['una moneda que no existe', { currencyCode: 'XYZ', currencyExponent: 2 }],
    ['ARS con 3 decimales', { currencyExponent: 3 }],
    ['CLP con 2 decimales', { currencyCode: 'CLP', currencyExponent: 2 }],
  ])('%s es bad_input: los decimales los decide la moneda', async (_what, change) => {
    expect(await failure(call(NUEVA, 'createHousehold', { ...hogar, ...change }))).toEqual({ key: 'bad_input' });
    expect(await asMember(NUEVA, ({ tx }) => tx`select id from public.households`)).toHaveLength(0);
  });

  test('en partes iguales la parte es 1 o 0', async () => {
    expect(await failure(call(NUEVA, 'createHousehold', { ...hogar, splitBasis: 'equal', myWeight: 2 }))).toEqual({ key: 'bad_input' });
  });

  test('los decimales que guarda son los de la moneda', async () => {
    const [home] = await asMember(NUEVA, async (ctx) => {
      await run(ctx, 'createHousehold', { ...hogar, currencyCode: 'CLP', currencyExponent: 0 });
      return ctx.tx`select currency_code, currency_exponent from public.households`;
    });
    expect(home).toEqual({ currency_code: 'CLP', currency_exponent: 0 });
  });

  test('70/20 lo rechaza la operación: rule con lo que falta repartir', async () => {
    const input = { ...hogar, splitBasis: 'percentage', myWeight: 70, unconnected: [{ displayName: 'Abuela', splitWeight: 20 }] };
    expect(await failure(call(NUEVA, 'createHousehold', input))).toEqual({ key: 'rule', reason: 'split_total', remaining: 1000 });
  });

  test('en partes iguales sin nadie que participe es rule', async () => {
    const input = { ...hogar, myWeight: 0, unconnected: [{ displayName: 'Abuela', splitWeight: 0 }] };
    expect(await failure(call(NUEVA, 'createHousehold', input))).toEqual({ key: 'rule', reason: 'split_total', remaining: 0 });
  });

  test('70/30 vale', async () => {
    const weights = await asMember(NUEVA, async (ctx) => {
      await run(ctx, 'createHousehold', { ...hogar, splitBasis: 'percentage', myWeight: 70, unconnected: [{ displayName: 'Abuela', splitWeight: 30 }] });
      await ctx.tx`set constraints all immediate`;
      return (await snapshot(ctx)).members.map((m) => m.weight);
    });
    expect(weights).toEqual([70, 30]);
  });

  test('la fecha es la del hogar: en Kiritimati ya empezó el período del 25, en GMT+12 todavía no', async () => {
    const start = (timeZone: string) => asMember(NUEVA, async (ctx) => {
      await run(ctx, 'createHousehold', { ...hogar, timeZone });
      return (await snapshot(ctx)).cycles[0]?.starts_on;
    }, { now: new Date('2026-12-25T02:30:00Z') });
    expect(await start('Pacific/Kiritimati')).toBe('2026-12-25');
    expect(await start('Etc/GMT+12')).toBe('2026-11-25');
  });
});

describe('updateHousehold', () => {
  test('la administradora cambia solo lo que manda', async () => {
    const [before, after] = await asMember(ANA, async (ctx) => {
      const old = await snapshot(ctx);
      expect(await run(ctx, 'updateHousehold', { name: ' Casa nueva ', settlementEnabled: false })).toBeNull();
      return [old.home, (await snapshot(ctx)).home];
    });
    expect(after).toEqual({ ...before, name: 'Casa nueva', settlement_enabled: false });
  });

  test('visibilidad, conteo de tarjetas y zona horaria', async () => {
    const home = await asMember(ANA, async (ctx) => {
      await run(ctx, 'updateHousehold', { defaultVisibility: 'private', cardCounting: 'due_date', timeZone: 'America/Montevideo' });
      return (await snapshot(ctx)).home;
    });
    expect(home).toMatchObject({ default_visibility: 'private', card_counting: 'due_date', time_zone: 'America/Montevideo' });
  });

  test('sin nada que cambiar, no cambia nada', async () => {
    const [before, after] = await asMember(ANA, async (ctx) => {
      const old = await snapshot(ctx);
      await run(ctx, 'updateHousehold', {});
      return [old, await snapshot(ctx)];
    });
    expect(after).toEqual(before);
  });

  test('un miembro común es no_permission', async () => {
    expect(await failure(call(BETO, 'updateHousehold', { name: 'Mía' }))).toEqual({ key: 'no_permission' });
  });

  test('sin hogar es no_household', async () => {
    expect(await failure(call(NOBODY, 'updateHousehold', { name: 'Mía' }))).toEqual({ key: 'no_household' });
  });

  test('una zona horaria que no existe es bad_input', async () => {
    expect(await failure(call(ANA, 'updateHousehold', { timeZone: 'Marte/Olimpo' }))).toEqual({ key: 'bad_input' });
  });

  test.each([
    ['un nombre vacío', { name: '  ' }],
    ['la regla del período (tiene su operación)', { periodRule: { kind: 'day_of_month', day: 5 } }],
  ])('%s es bad_input', async (_what, input) => {
    expect(await failure(call(ANA, 'updateHousehold', input))).toEqual({ key: 'bad_input' });
  });
});

describe('setPeriodRule', () => {
  const firstThursday = { kind: 'week_of_month', week: '1', weekday: 4 };
  const cycles = ({ tx }: Ctx) => tx`select id, seq, starts_on::text, ends_on::text from public.billing_cycles order by seq`;

  // Un período pasado, el actual y dos futuros, y un resumen en el siguiente.
  beforeEach(() => asOwner(async (tx) => {
    await tx`insert into public.billing_cycles (id, household_id, seq, starts_on, ends_on) values
      ('c9000000-0000-0000-0000-000000000000', ${CASA}, -1, current_date - 50, current_date - 21),
      ('c2000000-0000-0000-0000-000000000000', ${CASA}, 2, current_date + 41, current_date + 71)`;
    await tx`insert into public.card_statements (household_id, payment_method_id, cycle_id, closes_on, due_on)
             values (${CASA}, 'da000000-0000-0000-0000-000000000000', 'c1000000-0000-0000-0000-000000000000', current_date + 5, current_date + 15)`;
  }));

  test('un miembro común es no_permission, y sin hogar no_household', async () => {
    expect(await failure(call(BETO, 'setPeriodRule', { rule: { kind: 'day_of_month', day: 5 } }))).toEqual({ key: 'no_permission' });
    expect(await failure(call(NOBODY, 'setPeriodRule', { rule: { kind: 'day_of_month', day: 5 } }))).toEqual({ key: 'no_household' });
  });

  test.each([
    ['a mano', { kind: 'manual' }],
    ['un día que no existe', { kind: 'day_of_month', day: 40 }],
  ])('%s es bad_input', async (_what, rule) => {
    expect(await failure(call(ANA, 'setPeriodRule', { rule }))).toEqual({ key: 'bad_input' });
  });

  test('pasa al primer jueves: el pasado y el actual no cambian, los futuros empalman y conservan id y orden', async () => {
    const { before, after, rule, statement } = await asMember(ANA, async (ctx) => {
      const old = await cycles(ctx);
      expect(await run(ctx, 'setPeriodRule', { rule: firstThursday })).toBeNull();
      const [home] = await ctx.tx`select period_rule from public.households`;
      const [s] = await ctx.tx`select cycle_id from public.card_statements`;
      return { before: old, after: await cycles(ctx), rule: home?.period_rule, statement: s?.cycle_id };
    });
    expect(rule).toEqual(firstThursday);
    expect(after.filter((c) => c.seq <= 0)).toEqual(before.filter((c) => c.seq <= 0));
    expect(after.map((c) => [c.id, c.seq])).toEqual(before.map((c) => [c.id, c.seq]));
    for (let i = 1; i < after.length; i++) {
      const previousEnd = new Date(`${after[i - 1]!.ends_on}T00:00:00Z`);
      previousEnd.setUTCDate(previousEnd.getUTCDate() + 1);
      expect(after[i]!.starts_on).toBe(previousEnd.toISOString().slice(0, 10));
    }
    const overlap = after.find((c) => c.seq === 1)!;
    const days = (Date.parse(overlap.ends_on) - Date.parse(overlap.starts_on)) / 86_400_000 + 1;
    expect(days).toBeGreaterThanOrEqual(15);
    expect(days).toBeLessThanOrEqual(49);
    const next = new Date(`${after.find((c) => c.seq === 2)!.starts_on}T00:00:00Z`);
    expect([next.getUTCDay(), next.getUTCDate() <= 7]).toEqual([4, true]);
    expect(statement).toBe('c1000000-0000-0000-0000-000000000000');
  });

  test('el otro hogar no se toca', async () => {
    const theirs = await asMember(ANA, async (ctx) => {
      await run(ctx, 'setPeriodRule', { rule: firstThursday });
      await ctx.tx`set local role postgres`;
      return ctx.tx`select period_rule, (select count(*)::int from public.billing_cycles where household_id = ${OTRA}) as cycles
                    from public.households where id = ${OTRA}`;
    });
    expect(theirs).toEqual([{ period_rule: { kind: 'day_of_month', day: 1 }, cycles: 0 }]);
  });

  test('sin período que contenga hoy, lo crea con la regla anterior', async () => {
    const created = await asMember(ZOE, async (ctx) => {
      await run(ctx, 'setPeriodRule', { rule: { kind: 'day_of_month', day: 15 } });
      return cycles(ctx);
    }, { now: NOCHEBUENA });
    expect(created).toEqual([expect.objectContaining({ seq: 0, starts_on: '2026-12-01', ends_on: '2026-12-31' })]);
  });
});

describe('currentPeriod', () => {
  const noCycles = () => asOwner((tx) => tx`delete from public.billing_cycles where household_id = ${CASA}`);
  const cycles = ({ tx }: Ctx) => tx`select seq, starts_on::text, ends_on::text from public.billing_cycles order by seq`;

  test('a las 23:30 del 24 en Buenos Aires (02:30 UTC del 25) da el período que contiene el 24', async () => {
    await noCycles();
    const [period, saved] = await asMember(ANA, async (ctx) => [await run(ctx, 'currentPeriod', {}), await cycles(ctx)], { now: NOCHEBUENA });
    expect(period).toEqual({ startsOn: '2026-11-25', endsOn: '2026-12-24', today: '2026-12-24' });
    expect(saved).toEqual([{ seq: 0, starts_on: '2026-11-25', ends_on: '2026-12-24' }]);
  });

  test('si ya está, lo devuelve sin crear otro', async () => {
    const [first, second, count] = await asMember(ANA, async (ctx) => {
      const a = await run(ctx, 'currentPeriod', {});
      const b = await run(ctx, 'currentPeriod', {});
      return [a, b, (await cycles(ctx)).length];
    });
    expect(second).toEqual(first);
    expect(count).toBe(2);
  });

  test('pasaron días sin guardar nada: crea los que faltan hasta hoy, sin huecos', async () => {
    await asOwner((tx) => tx`update public.billing_cycles set starts_on = starts_on - 80, ends_on = ends_on - 80 where household_id = ${CASA}`);
    const saved = await asMember(BETO, async (ctx) => {
      const period = await run(ctx, 'currentPeriod', {}) as { startsOn: string; endsOn: string; today: string };
      expect(period.startsOn <= period.today && period.today <= period.endsOn).toBe(true);
      const all = await cycles(ctx);
      expect(await run(ctx, 'currentPeriod', {})).toEqual(period);
      expect(await cycles(ctx)).toEqual(all);
      return all;
    });
    expect(saved.length).toBeGreaterThan(2);
    expect(saved.map((c) => c.seq)).toEqual(saved.map((_, i) => i));
  });

  test('un miembro común también lo crea si falta', async () => {
    await noCycles();
    const period = await call(BETO, 'currentPeriod', {}, NOCHEBUENA);
    expect(period).toEqual({ startsOn: '2026-11-25', endsOn: '2026-12-24', today: '2026-12-24' });
  });

  test('sin hogar es no_household', async () => {
    expect(await failure(call(NOBODY, 'currentPeriod', {}))).toEqual({ key: 'no_household' });
  });
});

describe('updateHousehold: la moneda predeterminada', () => {
  const money = async ({ tx }: Ctx) => (await tx`select currency_code::text as code, currency_exponent as exponent from public.households`)[0];

  test('guarda el código y sus decimales, sin tocar el tope ya puesto', async () => {
    const got = await asMember(ANA, async (ctx) => {
      await run(ctx, 'setBudget', { amountMinor: 1_000, thresholds: [100] });
      await run(ctx, 'updateHousehold', { currencyCode: 'CLP' });
      return { home: await money(ctx), budget: (await ctx.tx`select currency_code::text as c from public.budget_configs`)[0]!.c };
    });
    expect(got).toEqual({ home: { code: 'CLP', exponent: 0 }, budget: 'ARS' });
  });

  test('solo quien administra', async () => {
    expect(await failure(call(BETO, 'updateHousehold', { currencyCode: 'USD' }))).toEqual({ key: 'no_permission' });
  });

  test('una moneda que no existe es bad_input', async () => {
    expect(await failure(call(ANA, 'updateHousehold', { currencyCode: 'XYZ' }))).toEqual({ key: 'bad_input' });
  });
});
