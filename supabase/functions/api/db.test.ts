import { asUser, closeDatabase, openDatabase, sslFor } from './db.ts';

// Como en la función: entra con el rol hogarly_api (contraseña local del seed).
beforeAll(() => openDatabase(process.env.API_DB_URL ?? 'postgresql://hogarly_api:solo-local@127.0.0.1:54322/postgres'));
afterAll(() => closeDatabase());

const who = (sub: string) => asUser({ sub, role: 'authenticated' }, async ({ tx, now }) => {
  const [row] = await tx`select current_user as role, auth.uid() as uid, auth.role() as claim_role`;
  return { ...row, now: now instanceof Date };
});

test('asUser entra como hogarly_api con la identidad verificada', async () => {
  const a = '00000000-0000-0000-0000-0000000000aa';
  const b = '00000000-0000-0000-0000-0000000000bb';
  // A la vez, cada llamada con la suya.
  const [first, second] = await Promise.all([who(a), who(b)]);
  expect(first).toEqual({ role: 'hogarly_api', uid: a, claim_role: 'authenticated', now: true });
  expect(second).toMatchObject({ uid: b });
});

describe('sslFor: cifrado hacia la base', () => {
  test('en remoto sin sslmode, obligatorio', () => {
    expect(sslFor('postgresql://hogarly_api.ref:x@aws-0-sa-east-1.pooler.supabase.com:6543/postgres')).toEqual({ ssl: 'require' });
  });
  test('si la URL dice sslmode, manda la URL', () => {
    expect(sslFor('postgresql://hogarly_api.ref:x@aws-0-sa-east-1.pooler.supabase.com:6543/postgres?sslmode=require')).toEqual({});
    expect(sslFor('postgresql://u:x@db.example.com:5432/postgres?sslmode=verify-full')).toEqual({});
  });
  test('en local y en la red de Docker, sin cifrado', () => {
    for (const host of ['127.0.0.1:54322', 'localhost:54322', '[::1]:54322', 'db:5432', 'host.docker.internal:54322']) {
      expect(sslFor(`postgresql://hogarly_api:solo-local@${host}/postgres`)).toEqual({});
    }
  });
});
