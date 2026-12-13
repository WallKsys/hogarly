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

const NOTIFYING_OPS = new Set([
  'createPurchase', 'updatePurchase', 'confirmOccurrence',
  'registerPayment', 'confirmPayment', 'rejectPayment',
]);

function triggerNotifications(): void {
  const secret = Deno.env.get('NOTIFY_SECRET') || Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  const baseUrl = Deno.env.get('SUPABASE_URL');
  if (!secret || !baseUrl) return;
  void fetch(`${baseUrl}/functions/v1/send-notifications`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${secret}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ checkStatements: false }),
  }).catch(() => {});
}

Deno.serve(async (req) => {
  try {
    const claims = await verify(req.headers.get('Authorization'), getClaims);
    const call = parseCall(await req.json().catch(() => undefined));
    const result = await asUser(claims, (ctx) => runCall(ctx, call));
    if (NOTIFYING_OPS.has(call.op)) triggerNotifications();
    return Response.json({ ok: true, result });
  } catch (e) {
    const { status, error } = toFailure(e);
    return Response.json({ ok: false, error }, { status });
  }
});
