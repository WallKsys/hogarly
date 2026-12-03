// Ediciones a la vez sobre todo el hogar, con transacciones de verdad: la versión del reparto y el
// bloqueo del hogar para los roles.
import { toFailure } from '../errors.ts';
import { as, newHome, owner, run, waiting, whileLocked } from '../test/commit.ts';

/** Cómo terminó cada llamada: su resultado o la clave de su error. */
const outcomes = (calls: Promise<unknown>[]) => Promise.all(calls.map((c) => c.then(
  (result) => ({ result }),
  (e: unknown) => toFailure(e).error,
)));

test('dos setHouseholdSplit con la misma versión: entra uno y el otro es stale', async () => {
  const home = await newHome({ withCycle: false });
  const [member] = await owner`select id from public.household_members where user_id = ${home.beto}`;
  const [ana] = await owner`select id from public.household_members where user_id = ${home.ana}`;
  // Los dos cambian algo (empiezan en 1 y 1): el que confirma primero sube la versión.
  const split = (a: number, b: number) =>
    ({ basis: 'equal', values: [{ memberId: ana!.id, value: a }, { memberId: member!.id, value: b }], version: 1 });
  let both: Promise<unknown[]> = Promise.resolve([]);
  await whileLocked(home.id, async () => {
    both = outcomes([
      as(home.ana, (ctx) => run(ctx, 'setHouseholdSplit', split(1, 0))),
      as(home.ana, (ctx) => run(ctx, 'setHouseholdSplit', split(0, 1))),
    ]);
    await waiting(2);
  });
  const results = await both;
  expect(results).toContainEqual({ result: null });
  expect(results).toContainEqual({ key: 'stale' });
});

test('dos administradores que se quitan el rol a la vez: el segundo ya es el último', async () => {
  const home = await newHome({ withCycle: false });
  await owner`update public.household_members set role = 'admin' where household_id = ${home.id}`;
  const ids = await owner`select user_id, id from public.household_members where household_id = ${home.id}`;
  const own = (userId: string) => ids.find((row) => row.user_id === userId)!.id as string;
  let both: Promise<unknown[]> = Promise.resolve([]);
  await whileLocked(home.id, async () => {
    both = outcomes([home.ana, home.beto].map((user) => as(user, (ctx) => run(ctx, 'updateMember', { id: own(user), role: 'member' }))));
    await waiting(2);
  });
  const results = await both;
  expect(results).toContainEqual({ result: null });
  expect(results).toContainEqual({ key: 'rule', reason: 'last_admin' });
  const [admins] = await owner`select count(*)::int as n from public.household_members where household_id = ${home.id} and role = 'admin'`;
  expect(admins!.n).toBe(1);
});
