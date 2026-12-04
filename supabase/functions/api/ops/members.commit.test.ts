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
  const [opened] = await owner`select split_version as version from public.households where id = ${home.id}`;
  const split = (a: number, b: number) =>
    ({ basis: 'equal', values: [{ memberId: ana!.id, value: a }, { memberId: member!.id, value: b }], version: opened!.version });
  let both: Promise<unknown[]> = Promise.resolve([]);
  await whileLocked(home.id, async () => {
    both = outcomes([
      as(home.ana, (ctx) => run(ctx, 'setHouseholdSplit', split(1, 0))),
      as(home.ana, (ctx) => run(ctx, 'setHouseholdSplit', split(0, 1))),
    ]);
    await waiting(2);
  });
  const results = await both;
  expect(results).toContainEqual({ result: { version: expect.any(Number) } });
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

test('cambiar el responsable a alguien que está saliendo: queda uno solo y nadie a cargo de un ex miembro', async () => {
  const home = await newHome({ withCycle: false });
  const [nene] = await owner`insert into public.household_members (household_id, guardian_member_id, display_name, split_weight)
                             select ${home.id}, id, 'Nene', 0 from public.household_members where user_id = ${home.ana} returning id`;
  const memberOf = async (userId: string) =>
    (await owner`select id from public.household_members where user_id = ${userId}`)[0]!.id as string;
  const [ana, beto] = [await memberOf(home.ana), await memberOf(home.beto)];
  let both: Promise<unknown[]> = Promise.resolve([]);
  await whileLocked(home.id, async () => {
    const exit = as(home.ana, (ctx) => run(ctx, 'deactivateMember', { id: beto, guardianId: ana, archive: true }));
    await waiting(1);
    const reassign = as(home.ana, (ctx) => run(ctx, 'updateMember', { id: nene!.id, guardianId: beto }));
    both = outcomes([exit, reassign]);
    await waiting(2);
  });
  const results = await both;
  expect(results.filter((r) => 'result' in (r as object))).toHaveLength(1);
  const orphans = await owner`select w.display_name from public.household_members w join public.household_members g on g.id = w.guardian_member_id
                              where w.household_id = ${home.id} and w.status = 'active' and g.status <> 'active'`;
  expect(orphans).toEqual([]);
});

test('la base: dos transacciones que quitan cada una a un administrador distinto, sin la operación, no dejan el hogar sin ninguno', async () => {
  const home = await newHome({ withCycle: false });
  await owner`update public.household_members set role = 'admin' where household_id = ${home.id}`;
  // Directo como hogarly_api, sin bloquear el hogar ni mirar el rol: solo queda la red de la base.
  const demote = (userId: string) => as(userId, async ({ tx }) => {
    await tx`update public.household_members set role = 'member' where user_id = ${userId}`;
  });
  let both: Promise<unknown[]> = Promise.resolve([]);
  await whileLocked(home.id, async () => {
    both = outcomes([demote(home.ana), demote(home.beto)]);
    await waiting(2); // las dos ya escribieron y esperan el hogar al confirmar
  });
  const results = await both;
  expect(results).toContainEqual({ result: undefined });
  expect(results).toContainEqual({ key: 'rule', reason: 'integrity' });
  const [admins] = await owner`select count(*)::int as n from public.household_members where household_id = ${home.id} and role = 'admin'`;
  expect(admins!.n).toBe(1);
});

test('salir con porcentajes: la parte pasa y la base la acepta al confirmar', async () => {
  const home = await newHome({ withCycle: false });
  await owner.begin(async (tx) => {
    await tx`update public.households set split_basis = 'percentage' where id = ${home.id}`;
    await tx`update public.household_members set split_weight = 50 where household_id = ${home.id}`;
  });
  await as(home.beto, (ctx) => run(ctx, 'leaveHousehold', { successors: [], archive: true }));
  const rows = await owner`select split_weight::float8 as weight from public.household_members
                            where household_id = ${home.id} and status = 'active'`;
  expect(rows.map((r) => r.weight)).toEqual([100]);
});
