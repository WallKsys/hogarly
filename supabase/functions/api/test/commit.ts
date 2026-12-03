// Arnés para lo que solo se ve con transacciones de verdad (Decisión 2): la función entra por su
// propia conexión como hogarly_api y confirma; cada prueba arma un hogar propio y lo borra.
// Importarlo registra los ganchos que abren la conexión y borran lo creado.
import postgres from 'postgres';
import { asUser, closeDatabase, openDatabase, type Ctx } from '../db.ts';
import { parseCall, runCall } from '../ops/index.ts';

/** Como postgres, para preparar y mirar sin RLS. */
export const owner = postgres(process.env.API_TEST_DB_URL ?? 'postgresql://postgres:postgres@127.0.0.1:54322/postgres', {
  max: 2, prepare: false, onnotice: () => {},
});
beforeAll(() => openDatabase(process.env.API_DB_URL ?? 'postgresql://hogarly_api:solo-local@127.0.0.1:54322/postgres'));
afterAll(async () => {
  await closeDatabase();
  await owner.end();
});

const users: string[] = [];
export const homes: string[] = [];
afterEach(async () => {
  await owner`delete from public.households where id = any(${homes.splice(0)}::uuid[])`;
  await owner`delete from auth.users where id = any(${users.splice(0)}::uuid[])`;
});

export async function newUser(): Promise<string> {
  const id = crypto.randomUUID();
  users.push(id);
  await owner`insert into auth.users (id, email) values (${id}, ${`${id}@example.test`})`;
  return id;
}

/** Un hogar con dos miembros (Ana administra) y, si se pide, el período de hoy ya guardado. */
export async function newHome({ withCycle }: { withCycle: boolean }) {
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

export const as = <T>(userId: string, work: (ctx: Ctx) => Promise<T>) => asUser({ sub: userId, role: 'authenticated' }, work);
export const run = (ctx: Ctx, op: string, input: unknown) => runCall(ctx, parseCall({ op, input }));

/** Tiene el hogar bloqueado desde otra conexión mientras corre `work`. */
export async function whileLocked<T>(householdId: string, work: () => Promise<T>): Promise<T> {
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
export async function waiting(n: number) {
  for (let i = 0; i < 100; i++) {
    const [row] = await owner`select count(*)::int as n from pg_stat_activity where usename = 'hogarly_api' and wait_event_type = 'Lock'`;
    if (row!.n >= n) return;
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  throw new Error(`No hay ${n} llamadas esperando el bloqueo`);
}
