// Lo de 120_invitations y 170_initial_weight que hacían las funciones SQL, ahora como operaciones.
// La invitación es para un email de Google: quien acepta todavía no es miembro y lee y escribe por
// las políticas angostas (240_invitations_and_exit las prueba sin la operación).
import { setIdentity, type Ctx } from '../db.ts';
import { toFailure } from '../errors.ts';
import { ANA, asMember, asOwner, BETO, googleUser, NOBODY, seedHome, ZOE } from '../test/harness.ts';
import { parseCall, runCall } from './index.ts';

const DANI = '00000000-0000-0000-0000-0000000000d1';
const EVA = '00000000-0000-0000-0000-0000000000d2';
const SIN_CONFIRMAR = '00000000-0000-0000-0000-0000000000d3';

beforeEach(async () => {
  await seedHome();
  await googleUser(DANI, 'Dani@Example.test');
  await googleUser(EVA, 'eva@example.test');
  await googleUser(SIN_CONFIRMAR, 'sin-confirmar@example.test', { verified: false });
});

const run = (ctx: Ctx, op: string, input: unknown) => runCall(ctx, parseCall({ op, input }));
const call = (userId: string, op: string, input: unknown, now?: Date) => asMember(userId, (ctx) => run(ctx, op, input), { now });
const failure = (promise: Promise<unknown>) => promise.then(
  () => { throw new Error('se esperaba un error'); },
  (e: unknown) => toFailure(e).error,
);
const fails = (ctx: Ctx, op: string, input: unknown) => failure(run(ctx, op, input));

const m = (k: string) => `${k}000000-0000-0000-0000-000000000000`;
const [ana, beto, abuela, fondo, zoe] = ['1a', '1b', '1d', '1e', '2f'].map(m) as [string, string, string, string, string];
const CASA = m('10');
const DAY = 86_400_000;

const invite = (email: string, memberId: string | null = null, role = 'member') => ({ email, role, memberId });
/** Una invitación de Ana, ya guardada (deshecha al final de la prueba, como todo). */
async function invitation(email: string, fields: Record<string, unknown> = {}): Promise<string> {
  const [row] = await asOwner((tx) => tx`insert into public.household_invitations ${tx({
    household_id: CASA, email, created_by_member_id: ana, ...fields,
  })} returning id`);
  return row!.id as string;
}

describe('createInvitation', () => {
  test('sin hogar es no_household; un miembro común no invita', async () => {
    expect(await failure(call(NOBODY, 'createInvitation', invite('x@example.test')))).toEqual({ key: 'no_household' });
    expect(await failure(call(BETO, 'createInvitation', invite('x@example.test')))).toEqual({ key: 'no_permission' });
  });

  test('un email inválido es bad_input', async () => {
    expect(await failure(call(ANA, 'createInvitation', invite('no-es-un-email')))).toEqual({ key: 'bad_input' });
  });

  test('invita a Dani a reclamar a Abuela: el email queda normalizado y la base pone quién invitó', async () => {
    const row = await asMember(ANA, async (ctx) => {
      const result = await run(ctx, 'createInvitation', invite('  DANI@example.test ', abuela));
      expect(result).toEqual({ invitationId: expect.any(String) });
      const { invitationId } = result as { invitationId: string };
      return (await ctx.tx`select email, member_id, role::text, created_by_member_id,
                                  round(extract(epoch from expires_at - created_at) / 86400) as days
                             from public.household_invitations where id = ${invitationId}`)[0];
    });
    expect(row).toEqual({ email: 'dani@example.test', member_id: abuela, role: 'member', created_by_member_id: ana, days: '7' });
  });

  test('no hay dos pendientes para el mismo email', async () => {
    await invitation('dani@example.test');
    expect(await failure(call(ANA, 'createInvitation', invite('Dani@example.test')))).toEqual({ key: 'already_exists' });
  });

  test('quien ya está en el hogar no se invita', async () => {
    await googleUser(BETO, 'beto@example.test');
    expect(await failure(call(ANA, 'createInvitation', invite('beto@example.test')))).toEqual({ key: 'already_exists' });
  });

  test.each([
    ['un perfil conectado', beto],
    ['el fondo', fondo],
  ])('%s no se reclama', async (_what, memberId) => {
    expect(await failure(call(ANA, 'createInvitation', invite('y@example.test', memberId)))).toEqual({ key: 'rule', reason: 'not_claimable' });
  });

  test('un perfil de otro hogar no existe', async () => {
    expect(await failure(call(ANA, 'createInvitation', invite('y@example.test', zoe)))).toEqual({ key: 'not_found' });
  });

  test('si venció (con la hora del servidor), se puede invitar de nuevo y la vencida queda anulada', async () => {
    await invitation('dani@example.test');
    const later = new Date(Date.now() + 8 * DAY);
    const rows = await asMember(ANA, async (ctx) => {
      await run(ctx, 'createInvitation', invite('dani@example.test', abuela));
      return ctx.tx`select revoked_at is not null as revoked from public.household_invitations
                     where email = 'dani@example.test' order by created_at, revoked_at nulls last`;
    }, { now: later });
    expect(rows).toEqual([{ revoked: true }, { revoked: false }]);
  });

  test('un perfil tiene una sola pendiente: la nueva, con otro email, reemplaza a la anterior y no toca las demás', async () => {
    const wrong = await invitation('mal@example.test', { member_id: abuela });
    const other = await invitation('ajena@example.test');
    const rows = await asMember(ANA, async (ctx) => {
      await run(ctx, 'createInvitation', invite('bien@example.test', abuela));
      return ctx.tx`select id, revoked_at is not null as revoked from public.household_invitations where id in (${wrong}, ${other})`;
    });
    expect(rows).toEqual(expect.arrayContaining([{ id: wrong, revoked: true }, { id: other, revoked: false }]));
  });
});

describe('revokeInvitation', () => {
  test('un miembro común no anula; un administrador de otro hogar no la encuentra', async () => {
    const id = await invitation('dani@example.test');
    expect(await failure(call(BETO, 'revokeInvitation', { id }))).toEqual({ key: 'no_permission' });
    expect(await failure(call(ZOE, 'revokeInvitation', { id }))).toEqual({ key: 'not_found' });
  });

  test('Ana la anula, una sola vez', async () => {
    const id = await invitation('dani@example.test');
    await asMember(ANA, async (ctx) => {
      expect(await run(ctx, 'revokeInvitation', { id })).toBeNull();
      expect(await fails(ctx, 'revokeInvitation', { id })).toEqual({ key: 'not_found' });
      expect((await ctx.tx`select revoked_at is not null as revoked from public.household_invitations where id = ${id}`)[0]?.revoked).toBe(true);
    });
  });
});

describe('invitations', () => {
  test('solo quien administra las ve', async () => {
    expect(await failure(call(BETO, 'invitations', {}))).toEqual({ key: 'no_permission' });
  });

  test('el estado sale de la hora del servidor y cada fecha, del día en la zona del hogar', async () => {
    await invitation('pendiente@example.test', { created_at: '2026-12-01T10:00:00Z', expires_at: '2026-12-08T02:00:00Z' });
    await invitation('vencida@example.test', { created_at: '2026-11-20T10:00:00Z', expires_at: '2026-11-27T10:00:00Z' });
    await invitation('aceptada@example.test', { created_at: '2026-11-19T10:00:00Z', accepted_at: '2026-11-21T01:00:00Z' });
    await invitation('anulada@example.test', { created_at: '2026-11-18T10:00:00Z', revoked_at: '2026-11-22T12:00:00Z' });
    const list = (now: Date) => call(ANA, 'invitations', {}, now);
    expect(await list(new Date('2026-12-05T12:00:00Z'))).toEqual([
      { id: expect.any(String), email: 'pendiente@example.test', status: 'pending', date: '2026-12-07' },
      { id: expect.any(String), email: 'vencida@example.test', status: 'expired', date: '2026-11-27' },
      { id: expect.any(String), email: 'aceptada@example.test', status: 'accepted', date: '2026-11-20' },
      { id: expect.any(String), email: 'anulada@example.test', status: 'revoked', date: '2026-11-22' },
    ]);
    const [pending] = await list(new Date('2026-12-08T02:00:00Z')) as { status: string }[];
    expect(pending?.status).toBe('expired');
  });
});

describe('acceptInvitation', () => {
  const accept = (userId: string, invitationId: string, now?: Date) => call(userId, 'acceptInvitation', { invitationId }, now);
  const notFound = { key: 'not_found' };

  test('otro email, una que no existe o un email sin confirmar: not_found, sin revelar el hogar', async () => {
    const id = await invitation('dani@example.test');
    await invitation('sin-confirmar@example.test');
    expect(await failure(accept(EVA, id))).toEqual(notFound);
    expect(await failure(accept(DANI, m('99')))).toEqual(notFound);
    const [unconfirmed] = await asOwner((tx) => tx`select id from public.household_invitations where email = 'sin-confirmar@example.test'`);
    expect(await failure(accept(SIN_CONFIRMAR, unconfirmed!.id))).toEqual(notFound);
  });

  test('anulada, vencida o usada: not_found', async () => {
    const revoked = await invitation('dani@example.test', { revoked_at: '2026-12-01T00:00:00Z' });
    expect(await failure(accept(DANI, revoked))).toEqual(notFound);
    const expired = await invitation('dani@example.test', { expires_at: '2026-12-01T00:00:00Z' });
    expect(await failure(accept(DANI, expired))).toEqual(notFound);
    await asOwner((tx) => tx`update public.household_invitations set revoked_at = now() where id = ${expired}`);
    const used = await invitation('dani@example.test', { accepted_at: '2026-12-01T00:00:00Z' });
    expect(await failure(accept(DANI, used))).toEqual(notFound);
  });

  test('vencida según la hora del servidor, aunque la base todavía no lo sepa', async () => {
    const id = await invitation('dani@example.test');
    expect(await failure(accept(DANI, id, new Date(Date.now() + 8 * DAY)))).toEqual(notFound);
  });

  test('el email que vale es el de Google, no el de la cuenta', async () => {
    const id = await invitation('ajena@example.test');
    await asOwner(async (tx) => {
      await tx`update auth.users set email = 'ajena@example.test' where id = ${EVA}`;
      await tx`insert into auth.identities (provider_id, user_id, provider, identity_data)
               values ('mail-d2', ${EVA}, 'email', '{"sub":"mail-d2","email":"ajena@example.test","email_verified":true}')`;
    });
    expect(await failure(accept(EVA, id))).toEqual(notFound);
  });

  test('Dani reclama a Abuela: el mismo perfil, con su usuario, sin responsable y con la visibilidad inicial del hogar', async () => {
    await asOwner((tx) => tx`update public.households set default_visibility = 'private' where id = ${CASA}`);
    const id = await invitation('dani@example.test', { member_id: abuela });
    const [result, row, used] = await asMember(DANI, async (ctx) => {
      const accepted = await run(ctx, 'acceptInvitation', { invitationId: id });
      await ctx.tx`set local role postgres`;
      return [accepted, (await ctx.tx`select id, user_id, guardian_member_id as guardian, visibility::text, display_name as name, role::text
                                       from public.household_members where id = ${abuela}`)[0],
              (await ctx.tx`select accepted_at is not null as accepted from public.household_invitations where id = ${id}`)[0]];
    });
    expect(result).toEqual({ householdId: CASA });
    expect(row).toEqual({ id: abuela, user_id: DANI, guardian: null, visibility: 'private', name: 'Abuela', role: 'member' });
    expect(used).toEqual({ accepted: true });
  });

  test('un reintento después de una respuesta perdida devuelve el mismo hogar; otra invitación, ya con hogar, es already_exists', async () => {
    const id = await invitation('dani@example.test', { member_id: abuela });
    await asMember(DANI, async (ctx) => {
      await run(ctx, 'acceptInvitation', { invitationId: id });
      expect(await run(ctx, 'acceptInvitation', { invitationId: id })).toEqual({ householdId: CASA });
      expect(await fails(ctx, 'acceptInvitation', { invitationId: m('99') })).toEqual({ key: 'already_exists' });
    });
  });

  test('con hogar, es already_exists aunque la invitación sea suya', async () => {
    await googleUser(ZOE, 'zoe@example.test');
    const id = await invitation('zoe@example.test');
    expect(await failure(accept(ZOE, id))).toEqual({ key: 'already_exists' });
  });

  test('un perfil que ya no se puede reclamar', async () => {
    const id = await invitation('dani@example.test', { member_id: abuela });
    await asOwner((tx) => tx`update public.household_members set status = 'inactive', left_at = now() where id = ${abuela}`);
    expect(await failure(accept(DANI, id))).toEqual({ key: 'rule', reason: 'not_claimable' });
  });

  test('Eva entra sin reclamar, como administradora: participa en partes iguales y su nombre sale del email', async () => {
    await asOwner((tx) => tx`update public.households set default_visibility = 'private' where id = ${CASA}`);
    const id = await invitation('eva@example.test', { role: 'admin' });
    const eva = await asMember(EVA, async (ctx) => {
      expect(await run(ctx, 'acceptInvitation', { invitationId: id })).toEqual({ householdId: CASA });
      return (await ctx.tx`select display_name as name, role::text, visibility::text, split_weight::float as weight, guardian_member_id as guardian
                            from public.household_members where user_id = ${EVA}`)[0];
    });
    expect(eva).toEqual({ name: 'eva', role: 'admin', visibility: 'private', weight: 1, guardian: null });
  });

  test('con nombre en su cuenta, entra con ese nombre', async () => {
    const id = await invitation('eva@example.test');
    const name = await asMember(EVA, async (ctx) => {
      await setIdentity(ctx.tx, { sub: EVA, role: 'authenticated', user_metadata: { full_name: ' Eva Pérez ' } });
      await run(ctx, 'acceptInvitation', { invitationId: id });
      return (await ctx.tx`select display_name from public.household_members where user_id = ${EVA}`)[0]?.display_name;
    });
    expect(name).toBe('Eva Pérez');
  });

  test('con porcentajes entra con 0 y los demás no cambian', async () => {
    await asOwner(async (tx) => {
      await tx`update public.household_members set split_weight = case id when ${ana} then 100 else 0 end where household_id = ${CASA} and kind = 'person'`;
      await tx`update public.households set split_basis = 'percentage' where id = ${CASA}`;
    });
    const id = await invitation('eva@example.test');
    const weights = await asMember(EVA, async (ctx) => {
      await run(ctx, 'acceptInvitation', { invitationId: id });
      return ctx.tx`select display_name as name, split_weight::float as weight from public.household_members
                     where household_id = ${CASA} and kind = 'person' and status = 'active' and user_id is not null order by display_name`;
    });
    expect(weights).toEqual([{ name: 'Ana', weight: 100 }, { name: 'Beto', weight: 0 }, { name: 'Caro', weight: 0 }, { name: 'eva', weight: 0 }]);
  });

  test('quien entra ya puede operar en su hogar', async () => {
    const id = await invitation('eva@example.test');
    await asMember(EVA, async (ctx) => {
      await run(ctx, 'acceptInvitation', { invitationId: id });
      expect(await run(ctx, 'setMyProfile', { displayName: 'Eva' })).toBeNull();
    });
  });
});
