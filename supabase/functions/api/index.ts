// La función `api`: verifica el token, valida el cuerpo, corre la operación en una transacción
// como quien llama y responde { ok: true, result } o { ok: false, error: { key, ...datos } }.
import { createClient } from '@supabase/supabase-js';
import { verify } from './auth.ts';
import { callLine } from './callLog.ts';
import { asUser, openDatabase } from './db.ts';
import { toFailure } from './errors.ts';
import { parseCall, runCall } from './ops/index.ts';
import { notifies, sendTrigger } from './notifying.ts';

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

function triggerNotifications(): void {
  const secret = Deno.env.get('NOTIFY_SECRET') || Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  const baseUrl = Deno.env.get('SUPABASE_URL');
  if (!secret || !baseUrl) return;
  // Sin esto la función puede apagarse al responder, con el pedido a medio salir.
  EdgeRuntime.waitUntil(sendTrigger(baseUrl, secret));
}

Deno.serve(async (req) => {
  const started = performance.now();
  let op = 'desconocida';
  try {
    const claims = await verify(req.headers.get('Authorization'), getClaims);
    const call = parseCall(await req.json().catch(() => undefined));
    op = call.op;
    const result = await asUser(claims, (ctx) => runCall(ctx, call));
    if (notifies(call.op)) triggerNotifications();
    console.log(callLine(op, performance.now() - started, 'ok'));
    return Response.json({ ok: true, result });
  } catch (e) {
    const { status, error } = toFailure(e);
    console.log(callLine(op, performance.now() - started, error.key));
    return Response.json({ ok: false, error }, { status });
  }
});
