import { DomainError } from '@/domain/errors.ts';
import { parseCall, runCall } from './index.ts';
import type { Ctx } from '../db.ts';
import { ANA, asMember, NOBODY, seedHome } from '../test/harness.ts';

beforeEach(() => seedHome());

// Como llega a la función: el cuerpo se valida contra el contrato y después corre la operación.
const call = (userId: string, body: unknown) => asMember(userId, (ctx) => runCall(ctx, parseCall(body)));

// Nombre/visibilidad/avisos de cada miembro del hogar de Ana, por id.
const profiles = (ctx: Ctx) => ctx.tx`
  select id, display_name || '/' || visibility || '/' || notifications_enabled as profile from public.household_members`
  .then((rows) => Object.fromEntries(rows.map((r) => [r.id, r.profile])));
const ANA_MEMBER = '1a000000-0000-0000-0000-000000000000';

// Corre setMyProfile como Ana y devuelve los perfiles de antes y de después.
async function change(input: unknown) {
  const before = await asMember(ANA, profiles);
  const after = await asMember(ANA, async (ctx) => {
    await expect(runCall(ctx, parseCall({ op: 'setMyProfile', input }))).resolves.toBeNull();
    return profiles(ctx);
  });
  return { before, after };
}

test('setMyProfile cambia solo el nombre, sin espacios de más', async () => {
  const { before, after } = await change({ displayName: '  Anita ' });
  expect(after).toEqual({ ...before, [ANA_MEMBER]: 'Anita/open/true' });
});

test('visibilidad y avisos, sin tocar el nombre ni a los demás', async () => {
  const { before, after } = await change({ visibility: 'private', notifications: false });
  expect(after).toEqual({ ...before, [ANA_MEMBER]: 'Ana/private/false' });
});

test('sin nada que cambiar, no cambia nada', async () => {
  const { before, after } = await change({});
  expect(after).toEqual(before);
});

test('un campo desconocido es bad_input', async () => {
  await expect(call(ANA, { op: 'setMyProfile', input: { displayName: 'Anita', role: 'admin' } }))
    .rejects.toMatchObject({ key: 'bad_input' });
});

test('un nombre vacío o demasiado largo es bad_input', async () => {
  await expect(call(ANA, { op: 'setMyProfile', input: { displayName: '   ' } })).rejects.toMatchObject({ key: 'bad_input' });
  await expect(call(ANA, { op: 'setMyProfile', input: { displayName: 'x'.repeat(41) } })).rejects.toMatchObject({ key: 'bad_input' });
});

test('sin hogar es no_household', async () => {
  const error = await call(NOBODY, { op: 'setMyProfile', input: { displayName: 'Nadie' } }).catch((e: unknown) => e);
  expect(error).toBeInstanceOf(DomainError);
  expect(error).toMatchObject({ key: 'no_household' });
});
