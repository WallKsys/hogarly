// Lo que solo se ve con transacciones de verdad (Decisión 2): todo o nada al confirmar, y quién
// bloquea el hogar (lo de 210_lock_only_to_create). Cada prueba arma un hogar propio y lo borra.
import { ensureCycleForSeq } from './cycles.ts';
import type { Ctx } from '../db.ts';
import { as, homes, newHome, newUser, owner, run, waiting, whileLocked } from '../test/commit.ts';

const cycleCount = async (householdId: string) =>
  (await owner`select count(*)::int as n from public.billing_cycles where household_id = ${householdId}`)[0]!.n as number;

test('dos currentPeriod a la vez sin período crean uno solo', async () => {
  const home = await newHome({ withCycle: false });
  let both: Promise<unknown[]> = Promise.resolve([]);
  await whileLocked(home.id, async () => {
    // Las dos ven que falta y quedan esperando el bloqueo del hogar.
    both = Promise.all([
      as(home.ana, (ctx) => run(ctx, 'currentPeriod', {})),
      as(home.beto, (ctx) => run(ctx, 'currentPeriod', {})),
    ]);
    await waiting(2);
  });
  const [first, second] = await both;
  expect(first).toMatchObject({ endsOn: expect.any(String) });
  expect(second).toEqual(first);
  expect(await cycleCount(home.id)).toBe(1);
});

test('con el período ya guardado, ninguna bloquea el hogar', async () => {
  const home = await newHome({ withCycle: true });
  const noWait = <T>(work: (ctx: Ctx) => Promise<T>) => as(home.beto, async (ctx) => {
    await ctx.tx`set local lock_timeout = '1s'`;
    return work(ctx);
  });
  await whileLocked(home.id, async () => {
    await expect(noWait((ctx) => run(ctx, 'currentPeriod', {}))).resolves.toMatchObject({ endsOn: expect.any(String) });
    await expect(noWait((ctx) => ensureCycleForSeq(ctx, home.id, 0))).resolves.toEqual(expect.any(String));
    // Si falta, sí: espera al otro y, con el límite, se rinde.
    await expect(noWait((ctx) => ensureCycleForSeq(ctx, home.id, 1))).rejects.toMatchObject({ code: '55P03' });
  });
  expect(await cycleCount(home.id)).toBe(1);
});

describe('createHousehold es todo o nada', () => {
  const input = (id: string) => ({
    id, name: 'Casa', currencyCode: 'ARS', currencyExponent: 2, timeZone: 'America/Argentina/Buenos_Aires',
    periodRule: { kind: 'day_of_month', day: 25 }, defaultVisibility: 'open', splitBasis: 'percentage', displayName: 'Ana',
    myWeight: 70, unconnected: [{ displayName: 'Abuela', splitWeight: 30 }], categories: ['Comida'], cashName: 'Efectivo',
  });
  const left = async (id: string) =>
    (await owner`select (select count(*) from public.households where id = ${id})
                      + (select count(*) from public.household_members where household_id = ${id})
                      + (select count(*) from public.categories where household_id = ${id})
                      + (select count(*) from public.billing_cycles where household_id = ${id}) as n`)[0]!.n;

  test('una falla a mitad (dos categorías iguales) no deja nada', async () => {
    const user = await newUser();
    const id = crypto.randomUUID();
    homes.push(id);
    await expect(as(user, (ctx) => run(ctx, 'createHousehold', { ...input(id), categories: ['Comida', ' comida'] })))
      .rejects.toMatchObject({ code: '23505' });
    expect(Number(await left(id))).toBe(0);
  });

  test('70/20 lo rechaza la operación y no deja nada', async () => {
    const user = await newUser();
    const id = crypto.randomUUID();
    homes.push(id);
    await expect(as(user, (ctx) => run(ctx, 'createHousehold', { ...input(id), unconnected: [{ displayName: 'Abuela', splitWeight: 20 }] })))
      .rejects.toMatchObject({ key: 'rule', data: { reason: 'split_total', remaining: 1000 } });
    expect(Number(await left(id))).toBe(0);
  });

  test('lo que se le escapa a la operación (0,5 en partes iguales) lo rechaza la base al confirmar y no deja nada', async () => {
    const user = await newUser();
    const id = crypto.randomUUID();
    homes.push(id);
    const half = { ...input(id), splitBasis: 'equal', myWeight: 1, unconnected: [{ displayName: 'Abuela', splitWeight: 0.5 }] };
    await expect(as(user, (ctx) => run(ctx, 'createHousehold', half))).rejects.toMatchObject({ code: '23514' });
    expect(Number(await left(id))).toBe(0);
  });

  test('70/30 queda guardado', async () => {
    const user = await newUser();
    const id = crypto.randomUUID();
    homes.push(id);
    await expect(as(user, (ctx) => run(ctx, 'createHousehold', input(id)))).resolves.toEqual({ householdId: id });
    expect(Number(await left(id))).toBe(1 + 2 + 1 + 1);
  });
});
