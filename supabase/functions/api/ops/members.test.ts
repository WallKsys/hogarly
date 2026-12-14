// Lo de 110_members, 170_initial_weight y 80_member_exit que hacían las funciones SQL, ahora como
// operaciones. La red de la base (al menos un administrador, la versión del reparto) sigue en pgTAP.
import { setIdentity, type Ctx } from '../db.ts';
import { toFailure } from '../errors.ts';
import { ANA, asMember, asOwner, BETO, CARO, NOBODY, seedHome, ZOE } from '../test/harness.ts';
import { parseCall, runCall } from './index.ts';

beforeEach(() => seedHome());

const run = (ctx: Ctx, op: string, input: unknown) => runCall(ctx, parseCall({ op, input }));
const call = (userId: string, op: string, input: unknown) => asMember(userId, (ctx) => run(ctx, op, input));
const failure = (promise: Promise<unknown>) => promise.then(
  () => { throw new Error('se esperaba un error'); },
  (e: unknown) => toFailure(e).error,
);
/** Como `failure`, dentro de una operación que ya está en curso. */
const fails = (ctx: Ctx, op: string, input: unknown) => failure(run(ctx, op, input));

const m = (k: string) => `${k}000000-0000-0000-0000-000000000000`;
const [ana, beto, caro, abuela, fondo, zoe] = ['1a', '1b', '1c', '1d', '1e', '2f'].map(m) as [string, string, string, string, string, string];
const CASA = m('10');

/** Los miembros del hogar 1 como los ve la base, por nombre. */
const members = ({ tx }: Ctx) => tx`
  select display_name as name, kind::text, role::text, status::text, guardian_member_id as guardian,
         split_weight::float as weight, left_at is not null as left
    from public.household_members where household_id = ${CASA} order by id`;
const byName = async (ctx: Ctx, name: string) => (await members(ctx)).find((row) => row.name === name);
const version = async ({ tx }: Ctx) => (await tx`select split_version from public.households`)[0]!.split_version as number;

describe('permisos', () => {
  test('sin hogar es no_household', async () => {
    expect(await failure(call(NOBODY, 'enableFund', { name: 'Pozo', guardianId: ana }))).toEqual({ key: 'no_household' });
  });

  test.each([
    ['agregar', 'addUnconnectedMember', { name: 'Nene', guardianId: beto }],
    ['cambiar roles', 'updateMember', { id: caro, role: 'admin' }],
    ['el reparto', 'setHouseholdSplit', { basis: 'equal', values: [], version: 1 }],
    ['crear el fondo', 'enableFund', { name: 'Pozo', guardianId: ana }],
    ['sacar a otro', 'deactivateMember', { id: caro, guardianId: ana, archive: true }],
  ])('un miembro común no puede %s', async (_what, op, input) => {
    expect(await failure(call(BETO, op, input))).toEqual({ key: 'no_permission' });
  });
});

describe('addUnconnectedMember', () => {
  test('agrega a Nene a cargo de Beto; en partes iguales participa', async () => {
    const nene = await asMember(ANA, async (ctx) => {
      expect(await run(ctx, 'addUnconnectedMember', { name: ' Nene ', guardianId: beto })).toEqual({ memberId: expect.any(String) });
      return byName(ctx, 'Nene');
    });
    expect(nene).toMatchObject({ kind: 'person', role: 'member', guardian: beto, weight: 1 });
  });

  test('con porcentajes entra con 0 y los demás no cambian', async () => {
    await asOwner((tx) => tx`update public.households set split_basis = 'percentage' where id = ${CASA}`);
    const all = await asMember(ANA, async (ctx) => {
      await run(ctx, 'addUnconnectedMember', { name: 'Bebe', guardianId: ana });
      return members(ctx);
    });
    expect(all.find((row) => row.name === 'Bebe')?.weight).toBe(0);
    expect(all.find((row) => row.name === 'Ana')?.weight).toBe(1);
  });

  test('repetir el pedido (sin distinguir mayúsculas) no lo duplica', async () => {
    await asMember(ANA, async (ctx) => {
      await run(ctx, 'addUnconnectedMember', { name: 'Nene', guardianId: ana });
      expect(await fails(ctx, 'addUnconnectedMember', { name: 'nene', guardianId: ana })).toEqual({ key: 'already_exists' });
    });
  });

  test.each([
    ['alguien sin la app', abuela],
    ['el fondo', fondo],
  ])('%s no es responsable', async (_what, guardianId) => {
    expect(await failure(call(ANA, 'addUnconnectedMember', { name: 'X', guardianId }))).toEqual({ key: 'rule', reason: 'guardian_invalid' });
  });

  test('un responsable de otro hogar no existe', async () => {
    expect(await failure(call(ANA, 'addUnconnectedMember', { name: 'X', guardianId: zoe }))).toEqual({ key: 'not_found' });
  });

  test.each([
    ['sin responsable', { name: 'X', guardianId: null }],
    ['sin nombre', { name: '  ', guardianId: ana }],
  ])('%s es bad_input', async (_what, input) => {
    expect(await failure(call(ANA, 'addUnconnectedMember', input))).toEqual({ key: 'bad_input' });
  });
});

describe('updateMember', () => {
  test('cambia nombre y responsable de Abuela, y nada más', async () => {
    const [before, after] = await asMember(ANA, async (ctx) => {
      const old = await members(ctx);
      expect(await run(ctx, 'updateMember', { id: abuela, name: ' Abu ', guardianId: caro })).toBeNull();
      return [old, await members(ctx)];
    });
    expect(after).toEqual(before.map((row) => (row.name === 'Abuela' ? { ...row, name: 'Abu', guardian: caro } : row)));
  });

  test('sin usuario no es administradora: lo rechaza la base', async () => {
    expect(await failure(call(ANA, 'updateMember', { id: abuela, role: 'admin' }))).toEqual({ key: 'rule', reason: 'integrity' });
  });

  test('ni queda sin responsable', async () => {
    expect(await failure(call(ANA, 'updateMember', { id: abuela, guardianId: null }))).toEqual({ key: 'bad_input' });
  });

  test('un registrado no tiene responsable', async () => {
    expect(await failure(call(ANA, 'updateMember', { id: beto, guardianId: ana }))).toEqual({ key: 'rule', reason: 'guardian_invalid' });
  });

  test('el responsable tiene que ser registrado', async () => {
    expect(await failure(call(ANA, 'updateMember', { id: fondo, guardianId: abuela }))).toEqual({ key: 'rule', reason: 'guardian_invalid' });
  });

  test('un miembro de otro hogar no existe', async () => {
    expect(await failure(call(ANA, 'updateMember', { id: zoe, name: 'Zoe' }))).toEqual({ key: 'not_found' });
  });

  test('no se quita el rol a la última administradora; con dos, sí, y el rol pasa de mano', async () => {
    expect(await failure(call(ANA, 'updateMember', { id: ana, role: 'member' }))).toEqual({ key: 'rule', reason: 'last_admin' });

    await asMember(ANA, async (ctx) => {
      expect(await run(ctx, 'updateMember', { id: beto, role: 'admin' })).toBeNull();
      expect(await run(ctx, 'updateMember', { id: ana, role: 'member' })).toBeNull();
      // Ana ya no administra.
      expect(await fails(ctx, 'updateMember', { id: beto, role: 'member' })).toEqual({ key: 'no_permission' });
    });
  });

  test('el último administrador no puede dejarlo, pero sí después de devolverlo', async () => {
    await asOwner((tx) => tx`update public.household_members set role = case when id = ${beto} then 'admin'::public.member_role else 'member' end
                              where id in (${ana}, ${beto})`);
    await asMember(BETO, async (ctx) => {
      expect(await fails(ctx, 'updateMember', { id: beto, role: 'member' })).toEqual({ key: 'rule', reason: 'last_admin' });
      await run(ctx, 'updateMember', { id: ana, role: 'admin' });
      await run(ctx, 'updateMember', { id: beto, role: 'member' });
      expect((await members(ctx)).filter((row) => row.role === 'admin').map((row) => row.name)).toEqual(['Ana']);
    });
  });
});

describe('setHouseholdSplit', () => {
  // Activos: Ana, Beto, Caro y Abuela. El fondo no tiene parte.
  const split = (version: number, ...weights: [string, number][]) =>
    ({ basis: 'percentage', values: weights.map(([memberId, value]) => ({ memberId, value })), version });

  test('70/30 pasa y queda guardado', async () => {
    const all = await asMember(ANA, async (ctx) => {
      const saved = await run(ctx, 'setHouseholdSplit', split(1, [ana, 7000], [beto, 3000], [caro, 0], [abuela, 0]));
      expect(saved).toEqual({ version: await version(ctx) });
      const [home] = await ctx.tx`select split_basis::text from public.households`;
      expect(home?.split_basis).toBe('percentage');
      return members(ctx);
    });
    expect(all.map((row) => row.weight)).toEqual([70, 30, 0, 0, 0]);
  });

  test('70/20 no suma 100', async () => {
    expect(await failure(call(ANA, 'setHouseholdSplit', split(1, [ana, 7000], [beto, 2000], [caro, 0], [abuela, 0]))))
      .toEqual({ key: 'rule', reason: 'split_total', remaining: 1000 });
  });

  test.each([
    ['faltan miembros activos', [[ana, 7000], [beto, 3000]]],
    ['un miembro repetido', [[ana, 7000], [ana, 3000], [beto, 0], [caro, 0]]],
    ['el fondo no tiene parte', [[ana, 7000], [beto, 3000], [caro, 0], [abuela, 0], [fondo, 0]]],
    ['un miembro ajeno', [[ana, 7000], [beto, 3000], [caro, 0], [zoe, 0]]],
  ] as [string, [string, number][]][])('%s', async (_what, weights) => {
    expect(await failure(call(ANA, 'setHouseholdSplit', split(1, ...weights)))).toEqual({ key: 'rule', reason: 'members_mismatch' });
  });

  test('dos con la misma versión: el segundo es stale y no cambia nada', async () => {
    await asMember(ANA, async (ctx) => {
      const opened = await version(ctx);
      await run(ctx, 'setHouseholdSplit', split(opened, [ana, 7000], [beto, 3000], [caro, 0], [abuela, 0]));
      expect(await version(ctx)).toBeGreaterThan(opened);
      expect(await fails(ctx, 'setHouseholdSplit', split(opened, [ana, 5000], [beto, 5000], [caro, 0], [abuela, 0])))
        .toEqual({ key: 'stale' });
      expect((await members(ctx)).map((row) => row.weight)).toEqual([70, 30, 0, 0, 0]);
    });
  });

  test('si se suma alguien, el reparto abierto de antes es stale, no integrantes distintos', async () => {
    await asMember(ANA, async (ctx) => {
      const opened = await version(ctx);
      await run(ctx, 'addUnconnectedMember', { name: 'Nuevo', guardianId: ana });
      expect(await fails(ctx, 'setHouseholdSplit', split(opened, [ana, 7000], [beto, 3000], [caro, 0], [abuela, 0])))
        .toEqual({ key: 'stale' });
    });
  });

  test('en partes iguales solo 1 o 0', async () => {
    const values = [[ana, 2], [beto, 1], [caro, 1], [abuela, 0]].map(([memberId, value]) => ({ memberId, value }));
    expect(await failure(call(ANA, 'setHouseholdSplit', { basis: 'equal', values, version: 1 }))).toEqual({ key: 'bad_input' });
  });

  test('cambiar el nombre del hogar no invalida un reparto abierto', async () => {
    await asMember(ANA, async (ctx) => {
      const opened = await version(ctx);
      await run(ctx, 'updateHousehold', { name: 'Casa nueva' });
      expect(await version(ctx)).toBe(opened);
      expect(await run(ctx, 'setHouseholdSplit', split(opened, [ana, 7000], [beto, 3000], [caro, 0], [abuela, 0]))).toHaveProperty('version');
    });
  });
});

describe('deactivateMember', () => {
  // Beto tiene 30 %, un medio propio y una tarjeta en el medio de Ana; Abuela está a cargo de Caro.
  beforeEach(() => asOwner(async (tx) => {
    await tx`update public.households set split_basis = 'percentage' where id = ${CASA}`;
    await tx`update public.household_members set split_weight = case id when ${ana} then 70 when ${beto} then 30 else 0 end
             where household_id = ${CASA} and kind = 'person'`;
    await tx`update public.household_members set guardian_member_id = ${caro} where id = ${abuela}`;
    await tx`insert into public.payment_methods (id, household_id, name, payer_member_id, default_split_mode, assigned_member_id) values
      (${m('d1')}, ${CASA}, 'Banco de Ana', ${ana}, 'household_rule', null),
      (${m('d2')}, ${CASA}, 'Banco de Beto', ${beto}, 'household_rule', null),
      (${m('d3')}, ${CASA}, 'De Beto, paga Ana', ${ana}, 'assigned_to_member', ${beto})`;
    await tx`insert into public.payment_cards (id, household_id, payment_method_id, holder_member_id) values
      (${m('e1')}, ${CASA}, ${m('d1')}, ${beto}), (${m('e2')}, ${CASA}, ${m('d2')}, ${caro}), (${m('e3')}, ${CASA}, ${m('d1')}, ${ana})`;
  }));
  const reassignBeto = async (ctx: Ctx) => run(ctx, 'setHouseholdSplit', {
    basis: 'percentage', version: await version(ctx),
    values: [[ana, 10000], [beto, 0], [caro, 0], [abuela, 0]].map(([memberId, value]) => ({ memberId, value })),
  });
  const exit = (id: string, guardianId: string, archive = true) => ({ id, guardianId, archive });

  test('lo que falta resolver antes', async () => {
    await asMember(ANA, async (ctx) => {
      expect(await fails(ctx, 'deactivateMember', exit(caro, ana))).toEqual({ key: 'rule', reason: 'has_wards' });
      await reassignBeto(ctx);
      expect(await fails(ctx, 'deactivateMember', exit(beto, ana, false))).toEqual({ key: 'rule', reason: 'has_resources' });
      expect(await fails(ctx, 'deactivateMember', exit(beto, caro))).toEqual({ key: 'rule', reason: 'guardian_invalid' });
      expect(await fails(ctx, 'deactivateMember', exit(beto, zoe))).toEqual({ key: 'not_found' });
      expect(await fails(ctx, 'deactivateMember', exit(ana, beto))).toEqual({ key: 'rule', reason: 'last_admin' });
      expect(await fails(ctx, 'deactivateMember', exit(zoe, ana))).toEqual({ key: 'not_found' });
    });
  });

  test('nadie responde por sus propios pagos al salir', async () => {
    await asOwner((tx) => tx`update public.household_members set role = 'admin' where id = ${beto}`);
    await asMember(ANA, async (ctx) => {
      await reassignBeto(ctx);
      expect(await fails(ctx, 'deactivateMember', exit(beto, beto))).toEqual({ key: 'rule', reason: 'guardian_invalid' });
    });
  });

  test('Beto sale por su cuenta: se archiva lo suyo, Ana responde por sus pagos y pierde el acceso en el momento', async () => {
    await asOwner(async (tx) => {
      await tx`update public.household_members set split_weight = case id when ${ana} then 100 else 0 end where household_id = ${CASA} and kind = 'person'`;
      await tx`insert into public.household_invitations (id, household_id, email, member_id, created_by_member_id)
               values (${m('f9')}, ${CASA}, 'otro@example.test', ${beto}, ${ana})`;
    });
    await asMember(BETO, async (ctx) => {
      expect(await run(ctx, 'deactivateMember', exit(beto, ana))).toBeNull();
      expect(await ctx.tx`select id from public.households`).toEqual([]);
      expect(await fails(ctx, 'setMyProfile', { displayName: 'Beto' })).toEqual({ key: 'no_household' });

      await ctx.tx`set local role postgres`;
      const archived = await ctx.tx`
        select (select string_agg(left(id::text, 2), ',' order by id) from public.payment_methods where archived_at is not null and household_id = ${CASA})
            || '/' || (select string_agg(left(id::text, 2), ',' order by id) from public.payment_cards where archived_at is not null) as ids`;
      expect(archived[0]?.ids).toBe('d2/e1,e2');
      const [d3] = await ctx.tx`select default_split_mode::text as mode, assigned_member_id from public.payment_methods where id = ${m('d3')}`;
      expect(d3).toEqual({ mode: 'ask_always', assigned_member_id: null });
      const [me] = await ctx.tx`select guardian_member_id, role::text, status::text, split_weight::float as weight, left_at is not null as left
                                 from public.household_members where id = ${beto}`;
      expect(me).toEqual({ guardian_member_id: ana, role: 'member', status: 'inactive', weight: 0, left: true });
      const [invitation] = await ctx.tx`select revoked_at is not null as revoked from public.household_invitations where id = ${m('f9')}`;
      expect(invitation?.revoked).toBe(true);
    });
  });

  test('la administradora saca a Abuela; los ex miembros a su cargo pasan al mismo responsable', async () => {
    await asOwner((tx) => tx`insert into public.household_members (id, household_id, display_name, status, guardian_member_id, split_weight, left_at)
                             values (${m('1f')}, ${CASA}, 'Ex', 'inactive', ${abuela}, 0, now())`);
    const all = await asMember(ANA, async (ctx) => {
      expect(await run(ctx, 'deactivateMember', exit(abuela, ana, false))).toBeNull();
      return members(ctx);
    });
    expect(all.find((row) => row.name === 'Abuela')).toMatchObject({ status: 'inactive', guardian: ana, left: true });
    expect(all.find((row) => row.name === 'Ex')).toMatchObject({ guardian: ana });
  });

  test('a quien sacaron, su siguiente operación es no_household', async () => {
    await asMember(ANA, async (ctx) => {
      await reassignBeto(ctx);
      await run(ctx, 'deactivateMember', exit(beto, ana));
      // En la misma transacción, la siguiente llamada es de Beto.
      await setIdentity(ctx.tx, { sub: BETO, role: 'authenticated' });
      expect(await fails(ctx, 'currentPeriod', {})).toEqual({ key: 'no_household' });
    });
  });
});

describe('quien sale deja su parte a los que quedan', () => {
  // Porcentajes Ana 50, Beto 30, Caro 20; Abuela (a cargo de Ana) en 0. Caro no tiene medios.
  beforeEach(() => asOwner(async (tx) => {
    await tx`update public.households set split_basis = 'percentage' where id = ${CASA}`;
    await tx`update public.household_members set split_weight = case id when ${ana} then 50 when ${beto} then 30 when ${caro} then 20 else 0 end
             where household_id = ${CASA} and kind = 'person'`;
    await tx`update public.household_members set split_weight = 0 where id = ${fondo}`;
  }));
  // En el orden de `members`: Ana, Beto, Caro, Abuela, fondo.
  const weights = async (ctx: Ctx) => (await members(ctx)).map((row) => row.weight);
  const values = (...pairs: [string, number][]) => pairs.map(([memberId, value]) => ({ memberId, value }));
  const remove = (split?: unknown, archive = true) => ({ id: caro, guardianId: ana, archive, ...(split !== undefined && { split }) });
  const split = async (ctx: Ctx, ...pairs: [string, number][]) => ({ values: values(...pairs), version: await version(ctx) });
  const sixtyForty: [string, number][] = [[ana, 6000], [beto, 4000], [abuela, 0]];

  test('sin reparto, en proporción', async () => {
    await asMember(ANA, async (ctx) => {
      await run(ctx, 'deactivateMember', remove());
      expect(await weights(ctx)).toEqual([62.5, 37.5, 0, 0, 0]);
      expect((await byName(ctx, 'Caro'))?.status).toBe('inactive');
    });
  });

  test('con el reparto de una administradora', async () => {
    await asMember(ANA, async (ctx) => {
      await run(ctx, 'deactivateMember', remove(await split(ctx, ...sixtyForty)));
      expect(await weights(ctx)).toEqual([60, 40, 0, 0, 0]);
    });
  });

  test.each([
    ['una versión vieja', sixtyForty, -1, true, { key: 'stale' }],
    ['no suma 100', [[ana, 6000], [beto, 3000], [abuela, 0]], 0, true, { key: 'rule', reason: 'split_total', remaining: 1000 }],
    ['incluye a quien sale', [...sixtyForty, [caro, 0]], 0, true, { key: 'rule', reason: 'members_mismatch' }],
    ['falta alguien que queda', [[ana, 6000], [beto, 4000]], 0, true, { key: 'rule', reason: 'members_mismatch' }],
  ] as [string, [string, number][], number, boolean, object][])('%s: no sale nadie ni cambia el reparto', async (_what, pairs, drift, archive, error) => {
    await asMember(ANA, async (ctx) => {
      const sent = { values: values(...pairs), version: (await version(ctx)) + drift };
      expect(await fails(ctx, 'deactivateMember', remove(sent, archive))).toEqual(error);
      expect(await weights(ctx)).toEqual([50, 30, 20, 0, 0]);
      expect((await byName(ctx, 'Caro'))?.status).toBe('active');
    });
  });

  test('si otra cosa frena la salida, el reparto queda como estaba', async () => {
    await asOwner((tx) => tx`insert into public.payment_methods (id, household_id, name, payer_member_id)
                             values (${m('d4')}, ${CASA}, 'Banco de Caro', ${caro})`);
    await asMember(ANA, async (ctx) => {
      expect(await fails(ctx, 'deactivateMember', remove(await split(ctx, ...sixtyForty), false)))
        .toEqual({ key: 'rule', reason: 'has_resources' });
      expect(await weights(ctx)).toEqual([50, 30, 20, 0, 0]);
    });
  });

  test('quien sale por su cuenta: en proporción', async () => {
    const after = await asMember(CARO, async (ctx) => {
      await run(ctx, 'leaveHousehold', { successors: [], archive: true });
      await ctx.tx`reset role`;
      return weights(ctx);
    });
    expect(after).toEqual([62.5, 37.5, 0, 0, 0]);
  });

  test('quien no administra no puede mandar un reparto', async () => {
    await asMember(CARO, async (ctx) => {
      expect(await fails(ctx, 'leaveHousehold', { successors: [], archive: true, split: await split(ctx, ...sixtyForty) }))
        .toEqual({ key: 'no_permission' });
      expect((await byName(ctx, 'Caro'))?.status).toBe('active');
    });
  });

  test('la administradora que se va elige cómo queda', async () => {
    await asOwner((tx) => tx`update public.household_members set guardian_member_id = ${beto} where guardian_member_id = ${ana}`);
    const after = await asMember(ANA, async (ctx) => {
      await run(ctx, 'leaveHousehold', {
        successors: [beto], archive: true, split: await split(ctx, [beto, 7000], [caro, 3000], [abuela, 0]),
      });
      await ctx.tx`reset role`;
      return weights(ctx);
    });
    expect(after).toEqual([0, 70, 30, 0, 0]);
  });

  test('partes iguales: si solo participaba quien sale, participan todos los que quedan', async () => {
    await asOwner(async (tx) => {
      await tx`update public.households set split_basis = 'equal' where id = ${CASA}`;
      await tx`update public.household_members set split_weight = case id when ${caro} then 1 else 0 end where household_id = ${CASA}`;
    });
    await asMember(ANA, async (ctx) => {
      await run(ctx, 'deactivateMember', remove());
      expect(await weights(ctx)).toEqual([1, 1, 0, 1, 0]);
    });
  });

  test('si nadie más tenía parte, en partes iguales y sin el fondo', async () => {
    await asOwner((tx) => tx`update public.household_members set split_weight = case id when ${caro} then 100 else 0 end
                             where household_id = ${CASA}`);
    await asMember(ANA, async (ctx) => {
      await run(ctx, 'deactivateMember', remove());
      expect(await weights(ctx)).toEqual([33.34, 33.33, 0, 33.33, 0]);
    });
  });
});

describe('enableFund', () => {
  test('ya hay un fondo activo', async () => {
    expect(await failure(call(ANA, 'enableFund', { name: 'Pozo', guardianId: ana }))).toEqual({ key: 'already_exists' });
  });

  test('se apaga y se vuelve a prender: es el mismo, sin parte, a cargo de Caro', async () => {
    const funds = await asMember(ANA, async (ctx) => {
      await run(ctx, 'deactivateMember', { id: fondo, guardianId: ana, archive: false });
      expect(await run(ctx, 'enableFund', { name: ' Pozo ', guardianId: caro })).toEqual({ memberId: fondo });
      return (await members(ctx)).filter((row) => row.kind === 'fund');
    });
    expect(funds).toEqual([{ name: 'Pozo', kind: 'fund', role: 'member', status: 'active', guardian: caro, weight: 0, left: false }]);
  });

  test('un hogar sin fondo lo crea', async () => {
    const fund = await asMember(ZOE, async (ctx) => {
      const { memberId } = await run(ctx, 'enableFund', { name: 'Conjunta', guardianId: zoe }) as { memberId: string };
      return (await ctx.tx`select id, kind::text, guardian_member_id, split_weight::float as weight from public.household_members where kind = 'fund'`)
        .map((row) => ({ ...row, same: row.id === memberId }));
    });
    expect(fund).toEqual([expect.objectContaining({ kind: 'fund', guardian_member_id: zoe, weight: 0, same: true })]);
  });

  test('el responsable tiene que ser registrado', async () => {
    await asOwner((tx) => tx`delete from public.household_members where id = ${fondo}`);
    expect(await failure(call(ANA, 'enableFund', { name: 'Pozo', guardianId: abuela }))).toEqual({ key: 'rule', reason: 'guardian_invalid' });
  });
});

describe('leaveHousehold', () => {
  const leave = (input: { confirmName?: string; successors?: string[]; archive?: boolean }) =>
    ({ successors: [], archive: false, ...input });
  const OURS = [CASA, m('20')];
  const homes = () => asOwner((tx) => tx`select name from public.households where id = any(${OURS}::uuid[]) order by name`);

  test('el único registrado borra el hogar solo si escribe su nombre', async () => {
    await asOwner((tx) => tx`insert into public.household_invitations (household_id, email, created_by_member_id)
                             values (${m('20')}, 'alguien@example.test', ${zoe})`);
    await asMember(ZOE, async (ctx) => {
      expect(await fails(ctx, 'leaveHousehold', leave({ confirmName: 'otra cosa' }))).toEqual({ key: 'rule', reason: 'name_mismatch' });
      expect(await fails(ctx, 'leaveHousehold', leave({}))).toEqual({ key: 'rule', reason: 'name_mismatch' });
      expect(await run(ctx, 'leaveHousehold', leave({ confirmName: ' Otra ' }))).toBeNull();
      expect(await fails(ctx, 'currentPeriod', {})).toEqual({ key: 'no_household' });
      await ctx.tx`set local role postgres`;
      expect(await ctx.tx`select name from public.households where id = any(${OURS}::uuid[])`).toEqual([{ name: 'Casa' }]);
      expect(await ctx.tx`select 1 from public.household_invitations where household_id = ${m('20')}`).toEqual([]);
    });
    expect(await homes()).toEqual([{ name: 'Casa' }, { name: 'Otra' }]);
  });

  test('un miembro común sale sin nombrar a nadie; responde por sus pagos la administradora', async () => {
    expect(await failure(call(BETO, 'leaveHousehold', leave({ successors: [caro] })))).toEqual({ key: 'no_permission' });
    const gone = await asMember(BETO, async (ctx) => {
      expect(await run(ctx, 'leaveHousehold', leave({ archive: true }))).toBeNull();
      await ctx.tx`set local role postgres`;
      return byName(ctx, 'Beto');
    });
    expect(gone).toMatchObject({ status: 'inactive', guardian: ana, role: 'member', weight: 0, left: true });
  });

  describe('la única administradora', () => {
    // Antes, Ana deja de tener a alguien a cargo: Abuela y el fondo pasan a Beto.
    beforeEach(() => asOwner((tx) => tx`update public.household_members set guardian_member_id = ${beto} where id in (${abuela}, ${fondo})`));

    test('tiene que nombrar a otro registrado activo de su hogar', async () => {
      await asMember(ANA, async (ctx) => {
        expect(await fails(ctx, 'leaveHousehold', leave({ archive: true }))).toEqual({ key: 'rule', reason: 'needs_admin' });
        for (const successor of [fondo, abuela, ana]) {
          expect(await fails(ctx, 'leaveHousehold', leave({ successors: [successor], archive: true })))
            .toEqual({ key: 'rule', reason: 'successor_invalid' });
        }
        expect(await fails(ctx, 'leaveHousehold', leave({ successors: [zoe], archive: true }))).toEqual({ key: 'not_found' });
      });
    });

    test('con recursos y sin confirmar no sale, y nadie cambia de rol', async () => {
      await asOwner((tx) => tx`insert into public.payment_methods (household_id, name, payer_member_id) values (${CASA}, 'De Ana', ${ana})`);
      expect(await failure(call(ANA, 'leaveHousehold', leave({ successors: [beto] })))).toEqual({ key: 'rule', reason: 'has_resources' });
      const admins = await asOwner((tx) => tx`select display_name from public.household_members where role = 'admin' and household_id = ${CASA}`);
      expect(admins).toEqual([{ display_name: 'Ana' }]);
    });

    test('con dos sucesores y confirmado, sale: quedan los dos y el primero responde por sus pagos', async () => {
      const all = await asMember(ANA, async (ctx) => {
        expect(await run(ctx, 'leaveHousehold', leave({ successors: [caro, beto], archive: true }))).toBeNull();
        expect(await ctx.tx`select id from public.households`).toEqual([]);
        await ctx.tx`set local role postgres`;
        return members(ctx);
      });
      expect(all.filter((row) => row.role === 'admin').map((row) => row.name).sort()).toEqual(['Beto', 'Caro']);
      expect(all.find((row) => row.name === 'Ana')).toMatchObject({ status: 'inactive', guardian: beto, role: 'member' });
    });
  });
});

describe('salida con saldos y cuotas futuras', () => {
  const CAT = m('ca');
  const VISA = m('da');
  const C0 = m('c0');
  const C1 = m('c1');

  const seedTx = async (opts: { id: string; cycleId: string; paidBy: string; amount: number; shares: [string, number][] }) => {
    await asOwner(async (tx) => {
      await tx`insert into public.purchases (id, household_id, payment_method_id, purchased_on, first_installment, installment_count, created_by_member_id)
               values (${opts.id}, ${CASA}, ${VISA}, private.household_today(${CASA}), 1, 1, ${opts.paidBy})`;
      const [row] = await tx<{ id: string }[]>`
        insert into public.transactions (household_id, purchase_id, cycle_id, category_id, payment_method_id, paid_by_member_id,
          purchased_on, amount_minor, scope, visibility, created_by_member_id)
        values (${CASA}, ${opts.id}, ${opts.cycleId}, ${CAT}, ${VISA}, ${opts.paidBy}, private.household_today(${CASA}), ${opts.amount}, 'common', 'open', ${opts.paidBy})
        returning id`;
      for (const [memberId, shareAmt] of opts.shares) {
        await tx`insert into public.transaction_shares (transaction_id, household_id, member_id, amount_minor)
                 values (${row!.id}, ${CASA}, ${memberId}, ${shareAmt})`;
      }
    });
  };

  test('con deuda hacia Caro y Ana como admin ajena: Beto no sale solo; Ana lo puede sacar solo con allowBalance', async () => {
    await seedTx({ id: m('a1'), cycleId: C0, paidBy: caro, amount: 10_000, shares: [[caro, 5_000], [beto, 5_000]] });
    expect(await failure(call(BETO, 'leaveHousehold', { successors: [], archive: true, allowBalance: true })))
      .toEqual({ key: 'rule', reason: 'has_balance' });
    expect(await failure(call(ANA, 'deactivateMember', { id: beto, guardianId: ana, archive: true })))
      .toEqual({ key: 'rule', reason: 'has_balance' });
    await expect(call(ANA, 'deactivateMember', { id: beto, guardianId: ana, archive: true, allowBalance: true })).resolves.toBeNull();
  });

  test('con pago pendiente por confirmar: rechaza con has_pending_payments si no hay permiso', async () => {
    await asOwner((tx) => tx`
      insert into public.settlement_payments (id, household_id, from_member_id, to_member_id, amount_minor, paid_on, status, created_by_member_id)
      values (${m('f1')}, ${CASA}, ${beto}, ${caro}, 2_000, private.household_today(${CASA}), 'pending', ${beto})`);
    expect(await failure(call(BETO, 'leaveHousehold', { successors: [], archive: true })))
      .toEqual({ key: 'rule', reason: 'has_pending_payments' });
  });

  test('sin ningún admin ajeno (deuda con la única admin Ana): Beto puede salir con allowBalance', async () => {
    await seedTx({ id: m('a2'), cycleId: C0, paidBy: ana, amount: 10_000, shares: [[ana, 5_000], [beto, 5_000]] });
    expect(await failure(call(BETO, 'leaveHousehold', { successors: [], archive: true })))
      .toEqual({ key: 'rule', reason: 'has_balance' });
    await expect(call(BETO, 'leaveHousehold', { successors: [], archive: true, allowBalance: true })).resolves.toBeNull();
  });

  test('con saldos apagados (settlement_enabled = false), la deuda no frena la salida', async () => {
    await seedTx({ id: m('a3'), cycleId: C0, paidBy: caro, amount: 10_000, shares: [[caro, 5_000], [beto, 5_000]] });
    await asOwner((tx) => tx`update public.households set settlement_enabled = false where id = ${CASA}`);
    await expect(call(BETO, 'leaveHousehold', { successors: [], archive: true })).resolves.toBeNull();
  });

  test('cuotas futuras al salir: las que pagaba quien sale se borran; en tarjetas de otro su parte pasa al pagador', async () => {
    // Cuota futura pagada por Beto (en c1, starts_on = current_date + 10)
    await seedTx({ id: m('a4'), cycleId: C1, paidBy: beto, amount: 10_000, shares: [[ana, 5_000], [beto, 5_000]] });
    // Cuota futura pagada por Ana donde Beto tenía 4.000
    await seedTx({ id: m('a5'), cycleId: C1, paidBy: ana, amount: 10_000, shares: [[ana, 6_000], [beto, 4_000]] });

    await asMember(ANA, async (ctx) => {
      await run(ctx, 'deactivateMember', { id: beto, guardianId: ana, archive: true });
      await ctx.tx`set local role postgres`;
      const [betoFuture] = await ctx.tx<{ deleted: boolean }[]>`
        select deleted_at is not null as deleted from public.transactions where purchase_id = ${m('a4')}`;
      expect(betoFuture?.deleted).toBe(true);

      const anaFutureShares = await ctx.tx<{ memberId: string; amount: number }[]>`
        select s.member_id as "memberId", s.amount_minor::int as amount
          from public.transaction_shares s join public.transactions t on t.id = s.transaction_id
         where t.purchase_id = ${m('a5')} order by s.member_id`;
      expect(anaFutureShares).toEqual([{ memberId: ana, amount: 10_000 }]);
    });
  });
});
