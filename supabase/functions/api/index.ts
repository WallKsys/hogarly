// La función `api`: verifica el token, valida el cuerpo, corre la operación en una transacción
// como quien llama y responde { ok: true, result } o { ok: false, error: { key, ...datos } }.
import { createClient } from '@supabase/supabase-js';
import { verify } from './auth.ts';
import { asUser, openDatabase } from './db.ts';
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
const getClaims = (token: string) => auth.getClaims(token);

Deno.serve(async (req) => {
  try {
    const claims = await verify(req.headers.get('Authorization'), getClaims);
    const call = parseCall(await req.json().catch(() => undefined));
    const result = await asUser(claims, (ctx) => runCall(ctx, call));
    return Response.json({ ok: true, result });
  } catch (e) {
    const { status, error } = toFailure(e);
    return Response.json({ ok: false, error }, { status });
  }
});
