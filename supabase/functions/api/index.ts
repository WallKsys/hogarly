// La función `api`: verifica el token, valida el cuerpo, corre la operación en una transacción
// como quien llama y responde { ok: true, result } o { ok: false, error: { key, ...datos } }.
import { createClient } from '@supabase/supabase-js';
import { DomainError } from '@/domain/errors.ts';
import { asUser, openDatabase, type Claims } from './db.ts';
import { toFailure } from './errors.ts';
import { parseCall, runCall } from './ops/index.ts';

const env = (name: string) => {
  const value = Deno.env.get(name);
  if (!value) throw new Error(`Falta la variable ${name}`);
  return value;
};

openDatabase(env('API_DB_URL'));
const auth = createClient(env('SUPABASE_URL'), env('SUPABASE_ANON_KEY'), {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
}).auth;

/** Firma y vencimiento verificados por Supabase Auth; solo sirve una sesión de usuario. */
async function verify(header: string | null): Promise<Claims> {
  const token = header?.match(/^Bearer (.+)$/)?.[1];
  if (!token) throw new DomainError('unauthenticated');
  const { data, error } = await auth.getClaims(token);
  const claims = data?.claims;
  if (error || !claims || claims.role !== 'authenticated' || typeof claims.sub !== 'string' || !claims.sub) {
    throw new DomainError('unauthenticated');
  }
  return claims as Claims;
}

Deno.serve(async (req) => {
  try {
    const claims = await verify(req.headers.get('Authorization'));
    const call = parseCall(await req.json().catch(() => undefined));
    const result = await asUser(claims, (ctx) => runCall(ctx, call));
    return Response.json({ ok: true, result });
  } catch (e) {
    const { status, error } = toFailure(e);
    return Response.json({ ok: false, error }, { status });
  }
});
