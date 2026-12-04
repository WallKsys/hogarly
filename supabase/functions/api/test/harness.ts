// Arnés de Jest para las operaciones: cada prueba corre en una transacción de `postgres` que
// se deshace al final, y cada `asMember` entra como la función (`hogarly_api` con la identidad
// de un usuario) dentro de un savepoint que también se deshace. Importarlo registra los ganchos
// beforeEach/afterEach que abren y deshacen esa transacción.
import postgres from 'postgres';
import { setIdentity, type Ctx } from '../db.ts';

const sql = postgres(process.env.API_TEST_DB_URL ?? 'postgresql://postgres:postgres@127.0.0.1:54322/postgres', {
  max: 1,
  prepare: false,
  onnotice: () => {},
});

class Undo extends Error {}

let current: { tx: postgres.TransactionSql; finish: () => void; done: Promise<unknown> } | null = null;

beforeEach(async () => {
  let finish = () => {};
  let opened!: (tx: postgres.TransactionSql) => void;
  const ready = new Promise<postgres.TransactionSql>((resolve) => (opened = resolve));
  const done = sql.begin(async (tx) => {
    opened(tx);
    await new Promise<void>((resolve) => (finish = resolve));
    throw new Undo();
  }).catch((e: unknown) => { if (!(e instanceof Undo)) throw e; });
  const tx = await ready;
  current = { tx, finish: () => finish(), done };
});

afterEach(async () => {
  current?.finish();
  await current?.done;
  current = null;
});

afterAll(() => sql.end());

function testTx() {
  if (!current) throw new Error('El arnés solo se usa dentro de una prueba');
  return current.tx;
}

/**
 * Corre `work` como la función, con la identidad de `userId`. Deshace lo que hizo, salvo con
 * `keep` (armar un hogar paso a paso): ahí queda hasta el final de la prueba, como todo.
 */
export async function asMember<T>(userId: string, work: (ctx: Ctx) => Promise<T>, opts: { now?: Date; keep?: boolean } = {}): Promise<T> {
  let result: T;
  try {
    await testTx().savepoint(async (tx) => {
      await tx`set local role hogarly_api`;
      await setIdentity(tx, { sub: userId, role: 'authenticated' });
      result = await work({ tx, now: opts.now ?? new Date() });
      if (!opts.keep) throw new Undo();
      // El savepoint queda: el rol y la identidad también, hasta que se devuelven.
      await tx`set local role postgres`;
      await tx`select set_config('request.jwt.claims', '', true)`;
    });
  } catch (e) {
    if (!(e instanceof Undo)) throw e;
  }
  return result!;
}

/** Prepara datos como `postgres` (sin RLS). Queda hasta el final de la prueba, que lo deshace. */
export function asOwner<T>(work: (tx: postgres.TransactionSql) => Promise<T>): Promise<T> {
  return work(testTx());
}

// Los mismos datos que tests.seed_home de pgTAP. Hogar 1: Ana (admin, abierta), Beto (privado),
// Caro, Abuela sin conexión y fondo, ambos a cargo de Ana. Hogar 2: Zoe.
export const ANA = '00000000-0000-0000-0000-0000000000a1';
export const BETO = '00000000-0000-0000-0000-0000000000b1';
export const CARO = '00000000-0000-0000-0000-0000000000c1';
export const ZOE = '00000000-0000-0000-0000-0000000000f1';
export const NOBODY = '00000000-0000-0000-0000-0000000000ff';

/** Un usuario con su cuenta de Google (como tests.google de pgTAP): el email que vale para invitar. */
export async function googleUser(id: string, email: string, { verified = true } = {}): Promise<void> {
  const tx = testTx();
  await tx`insert into auth.users (id, email) values (${id}, ${email}) on conflict (id) do nothing`;
  await tx`
    insert into auth.identities (provider_id, user_id, provider, identity_data)
    values (${`google-${id}`}, ${id}, 'google', ${tx.json({ sub: `google-${id}`, email, email_verified: verified })})
    on conflict (provider_id, provider) do update set identity_data = excluded.identity_data`;
}

export async function seedHome(): Promise<void> {
  const tx = testTx();
  await tx`
    insert into auth.users (id, email) values
      ('00000000-0000-0000-0000-0000000000a1', 'ana@example.test'),
      ('00000000-0000-0000-0000-0000000000b1', 'beto@example.test'),
      ('00000000-0000-0000-0000-0000000000c1', 'caro@example.test'),
      ('00000000-0000-0000-0000-0000000000f1', 'zoe@example.test')`;
  await tx`
    insert into public.households (id, name, currency_code, currency_exponent, time_zone, period_rule) values
      ('10000000-0000-0000-0000-000000000000', 'Casa', 'ARS', 2, 'America/Argentina/Buenos_Aires', '{"kind":"day_of_month","day":25}'),
      ('20000000-0000-0000-0000-000000000000', 'Otra', 'ARS', 2, 'America/Argentina/Buenos_Aires', '{"kind":"day_of_month","day":1}')`;
  await tx`
    insert into public.household_members (id, household_id, user_id, display_name, role, visibility) values
      ('1a000000-0000-0000-0000-000000000000', '10000000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-0000000000a1', 'Ana', 'admin', 'open'),
      ('1b000000-0000-0000-0000-000000000000', '10000000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-0000000000b1', 'Beto', 'member', 'private'),
      ('1c000000-0000-0000-0000-000000000000', '10000000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-0000000000c1', 'Caro', 'member', 'open'),
      ('2f000000-0000-0000-0000-000000000000', '20000000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-0000000000f1', 'Zoe', 'admin', 'open')`;
  await tx`
    insert into public.household_members (id, household_id, kind, display_name, guardian_member_id, split_weight) values
      ('1d000000-0000-0000-0000-000000000000', '10000000-0000-0000-0000-000000000000', 'person', 'Abuela', '1a000000-0000-0000-0000-000000000000', 0),
      ('1e000000-0000-0000-0000-000000000000', '10000000-0000-0000-0000-000000000000', 'fund', 'Fondo', '1a000000-0000-0000-0000-000000000000', 0)`;
  await tx`
    insert into public.billing_cycles (id, household_id, seq, starts_on, ends_on) values
      ('c0000000-0000-0000-0000-000000000000', '10000000-0000-0000-0000-000000000000', 0, current_date - 20, current_date + 9),
      ('c1000000-0000-0000-0000-000000000000', '10000000-0000-0000-0000-000000000000', 1, current_date + 10, current_date + 40)`;
  await tx`
    insert into public.categories (id, household_id, name) values
      ('ca000000-0000-0000-0000-000000000000', '10000000-0000-0000-0000-000000000000', 'Comida'),
      ('cb000000-0000-0000-0000-000000000000', '20000000-0000-0000-0000-000000000000', 'Ajena')`;
  await tx`
    insert into public.payment_methods (id, household_id, name) values
      ('da000000-0000-0000-0000-000000000000', '10000000-0000-0000-0000-000000000000', 'Visa')`;
  // Sumar miembros sube la versión del reparto: los casos parten de la 1.
  await tx`update public.households set split_version = 1`;
}
