// Lo que solo se ve con transacciones de verdad (Decisión 2): todo o nada al confirmar, y quién
// bloquea el hogar (lo de 210_lock_only_to_create). Cada prueba arma un hogar propio y lo borra.
import postgres from 'postgres';
import { asUser, closeDatabase, openDatabase, type Ctx } from '../db.ts';
import { ensureCycleForSeq } from './cycles.ts';
import { parseCall, runCall } from './index.ts';

const owner = postgres(process.env.API_TEST_DB_URL ?? 'postgresql://postgres:postgres@127.0.0.1:54322/postgres', {
  max: 2, prepare: false, onnotice: () => {},
});
beforeAll(() => openDatabase(process.env.API_DB_URL ?? 'postgresql://hogarly_api:solo-local@127.0.0.1:54322/postgres'));
afterAll(async () => {
  await closeDatabase();
  await owner.end();
});

const users: string[] = [];
const homes: string[] = [];
afterEach(async () => {
  await owner`delete from public.households where id = any(${homes.splice(0)}::uuid[])`;
  await owner`delete from auth.users where id = any(${users.splice(0)}::uuid[])`;
});

async function newUser(): Promise<string> {
  const id = crypto.randomUUID();
  users.push(id);
  await owner`insert into auth.users (id, email) values (${id}, ${`${id}@example.test`})`;
  return id;
}

/** Un hogar con dos miembros y, si se pide, el período de hoy ya guardado. */
async function newHome({ withCycle }: { withCycle: boolean }) {
  const [ana, beto] = [await newUser(), await newUser()];
  const id = crypto.randomUUID();
  homes.push(id);
  await owner`insert into public.households (id, name, currency_code, currency_exponent, time_zone, period_rule)
              values (${id}, 'Prueba', 'ARS', 2, 'UTC', '{"kind":"day_of_month","day":1}')`;
  await owner`insert into public.household_members (household_id, user_id, display_name, role) values
              (${id}, ${ana}, 'Ana', 'admin'), (${id}, ${beto}, 'Beto', 'member')`;
  if (withCycle) {
    await owner`insert into public.billing_cycles (household_id, seq, starts_on, ends_on)
                values (${id}, 0, current_date - 30, current_date + 30)`;
  }
  return { id, ana, beto };
}

const as = <T>(userId: string, work: (ctx: Ctx) => Promise<T>) => asUser({ sub: userId, role: 'authenticated' }, work);
const run = (ctx: Ctx, op: string, input: unknown) => runCall(ctx, parseCall({ op, input }));

/** Tiene el hogar bloqueado desde otra conexión mientras corre `work`. */
async function whileLocked<T>(householdId: string, work: () => Promise<T>): Promise<T> {
  let release = () => {};
  let locked = () => {};
  const isLocked = new Promise<void>((resolve) => (locked = resolve));
  const holder = owner.begin(async (tx) => {
    await tx`select 1 from public.households where id = ${householdId} for update`;
    locked();
    await new Promise<void>((resolve) => (release = resolve));
  });
  await isLocked;
  try {
    return await work();
  } finally {
    release();
    await holder;
  }
}

/** Espera hasta que `n` llamadas de la función estén esperando un bloqueo. */
async function waiting(n: number) {
  for (let i = 0; i < 100; i++) {
    const [row] = await owner`select count(*)::int as n from pg_stat_activity where usename = 'hogarly_api' and wait_event_type = 'Lock'`;
    if (row!.n >= n) return;
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  throw new Error(`No hay ${n} llamadas esperando el bloqueo`);
}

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

  test('70/20 falla al confirmar y no deja nada', async () => {
    const user = await newUser();
    const id = crypto.randomUUID();
    homes.push(id);
    await expect(as(user, (ctx) => run(ctx, 'createHousehold', { ...input(id), unconnected: [{ displayName: 'Abuela', splitWeight: 20 }] })))
      .rejects.toMatchObject({ code: '23514' });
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
