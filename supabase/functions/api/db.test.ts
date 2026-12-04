import { asUser, closeDatabase, openDatabase, sslFor } from './db.ts';
import { SUPABASE_ROOT_CA } from './supabaseCa.ts';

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
  const verified = { ssl: { ca: SUPABASE_ROOT_CA, rejectUnauthorized: true } };
  const pooler = 'postgresql://hogarly_api.ref:x@aws-0-sa-east-1.pooler.supabase.com:6543/postgres';

  test('la raíz es la de Supabase, entera', () => {
    expect(SUPABASE_ROOT_CA).toContain('-----BEGIN CERTIFICATE-----');
    expect(SUPABASE_ROOT_CA.trim().endsWith('-----END CERTIFICATE-----')).toBe(true);
  });
  test('en remoto, verificado contra la raíz de Supabase, con o sin sslmode', () => {
    expect(sslFor(pooler)).toEqual(verified);
    expect(sslFor(`${pooler}?sslmode=require`)).toEqual(verified);
    expect(sslFor('postgresql://u:x@db.example.com:5432/postgres?sslmode=disable')).toEqual(verified);
  });
  test('una IPv6 literal no es local: verificado', () => {
    expect(sslFor('postgresql://u:x@[2600::1]:5432/postgres')).toEqual(verified);
  });
  test('en local y en la red de Docker, sin cifrado (o lo que diga la URL)', () => {
    for (const host of ['127.0.0.1:54322', 'localhost:54322', '[::1]:54322', 'db:5432', 'host.docker.internal:54322']) {
      expect(sslFor(`postgresql://hogarly_api:solo-local@${host}/postgres`)).toEqual({});
      expect(sslFor(`postgresql://hogarly_api:solo-local@${host}/postgres?sslmode=require`)).toEqual({});
    }
  });
});
