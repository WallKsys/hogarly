// Edge Function `delete-account`: borra la cuenta del usuario autenticado (datos propios + Auth).
import { createClient } from '@supabase/supabase-js';
import postgres from 'postgres';
import { verify } from '../api/auth.ts';
import { sslFor } from '../api/db.ts';
import { toFailure } from '../api/errors.ts';
import { deleteAccount } from './deleteAccount.ts';

const env = (name: string) => {
  const value = Deno.env.get(name);
  if (!value) throw new Error(`Falta la variable ${name}`);
  return value;
};

const authClient = createClient(env('SUPABASE_URL'), env('SUPABASE_ANON_KEY'), {
  auth: { persistSession: false, autoRefreshToken: false },
}).auth;
const getClaims = (token: string) => authClient.getClaims(token);

const adminAuth = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), {
  auth: { persistSession: false, autoRefreshToken: false },
}).auth.admin;

let sql: postgres.Sql | null = null;
function db(): postgres.Sql {
  if (!sql) {
    const url = env('SUPABASE_DB_URL');
    sql = postgres(url, { max: 2, prepare: false, onnotice: () => {}, ...sslFor(url) });
  }
  return sql;
}

Deno.serve(async (req) => {
  try {
    if (req.method !== 'POST') {
      return Response.json({ ok: false, error: { key: 'bad_input' } }, { status: 400 });
    }
    const claims = await verify(req.headers.get('Authorization'), getClaims);
    const body = await req.json().catch(() => ({}));
    if (typeof body?.confirm !== 'string' || body.confirm.trim().toUpperCase() !== 'BORRAR') {
      return Response.json({ ok: false, error: { key: 'bad_input' } }, { status: 400 });
    }
    const result = await deleteAccount(db(), claims.sub, async (userId) => {
      const { error } = await adminAuth.deleteUser(userId);
      if (error) throw error;
    }, { allowBalance: body.allowBalance === true });
    return Response.json({ ok: true, result });
  } catch (e) {
    const { status, error } = toFailure(e);
    if (status === 500) console.error('delete-account error', e);
    return Response.json({ ok: false, error }, { status });
  }
});
