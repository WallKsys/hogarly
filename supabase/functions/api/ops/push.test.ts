// El token de avisos de este celular: se guarda siempre para quien llama, nunca para otro.
import type { Ctx } from '../db.ts';
import { toFailure } from '../errors.ts';
import { ANA, asMember, asOwner, BETO, seedHome } from '../test/harness.ts';
import { parseCall, runCall } from './index.ts';

beforeEach(() => seedHome());

const NOW = new Date('2026-12-03T15:04:05.000Z');
const run = (ctx: Ctx, input: unknown) => runCall(ctx, parseCall({ op: 'savePushToken', input }));
const call = (userId: string, input: unknown, now = NOW) => asMember(userId, (ctx) => run(ctx, input), { now });
const failure = (promise: Promise<unknown>) => promise.then(
  () => { throw new Error('se esperaba un error'); },
  (e: unknown) => toFailure(e).error,
);
const tokens = () => asOwner((tx) => tx`select token, user_id, platform, updated_at from public.push_tokens order by token`);
const TOKEN = 'ExponentPushToken[celular-de-ana]';

test('se guarda para mí, con la hora del servidor', async () => {
  // asMember deshace lo suyo: se mira dentro de la misma llamada.
  const rows = await asMember(ANA, async (ctx) => {
    await expect(run(ctx, { token: TOKEN, platform: 'android' })).resolves.toBeNull();
    return ctx.tx`select token, user_id, platform, updated_at from public.push_tokens`;
  }, { now: NOW });
  expect(rows).toEqual([{ token: TOKEN, user_id: ANA, platform: 'android', updated_at: NOW }]);
});

test('guardarlo otra vez lo actualiza, sigue siendo mío', async () => {
  const later = new Date(NOW.getTime() + 86_400_000);
  const rows = await asMember(ANA, async (ctx) => {
    await run(ctx, { token: TOKEN, platform: 'android' });
    await run({ ...ctx, now: later }, { token: TOKEN, platform: 'ios' });
    return ctx.tx`select token, user_id, platform, updated_at from public.push_tokens`;
  }, { now: NOW });
  expect(rows).toEqual([{ token: TOKEN, user_id: ANA, platform: 'ios', updated_at: later }]);
});

test('el token de otro no se pisa: no_permission y sigue siendo suyo', async () => {
  await asOwner((tx) => tx`insert into public.push_tokens (token, user_id, platform) values (${TOKEN}, ${BETO}, 'android')`);
  expect(await failure(call(ANA, { token: TOKEN, platform: 'ios' }))).toEqual({ key: 'no_permission' });
  expect(await tokens()).toMatchObject([{ token: TOKEN, user_id: BETO, platform: 'android' }]);
});

test.each([
  ['el usuario como dato', { token: TOKEN, platform: 'android', userId: BETO }],
  ['una plataforma desconocida', { token: TOKEN, platform: 'web' }],
  ['un token vacío', { token: '', platform: 'android' }],
])('%s es bad_input', async (_what, input) => {
  expect(await failure(call(ANA, input))).toEqual({ key: 'bad_input' });
});

test('deletePushToken borra mi token y no toca el de otro', async () => {
  const otherToken = 'ExponentPushToken[celular-de-beto]';
  await asOwner((tx) => tx`
    insert into public.push_tokens (token, user_id, platform) values
      (${TOKEN}, ${ANA}, 'android'),
      (${otherToken}, ${BETO}, 'android')`);

  const rows = await asMember(ANA, async (ctx) => {
    await expect(runCall(ctx, parseCall({ op: 'deletePushToken', input: { token: TOKEN } }))).resolves.toBeNull();
    await expect(runCall(ctx, parseCall({ op: 'deletePushToken', input: { token: otherToken } }))).resolves.toBeNull();
    return ctx.tx`select token from public.push_tokens where user_id = ${ANA}`;
  }, { now: NOW });
  expect(rows).toEqual([]);
  // El token de Beto sigue intacto.
  expect(await tokens()).toMatchObject([
    { token: TOKEN, user_id: ANA },
    { token: otherToken, user_id: BETO },
  ]);
});
