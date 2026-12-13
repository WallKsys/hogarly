// Edge Function `send-notifications`: encola resúmenes vencidos (si se pide) y despacha
// `private.notification_outbox` vía Expo Push API. Protegida con `NOTIFY_SECRET` o `SUPABASE_SERVICE_ROLE_KEY`.
import postgres from 'postgres';
import { sslFor } from '../api/db.ts';
import { dispatchOutbox, sendViaExpo } from './dispatch.ts';

const env = (name: string) => {
  const value = Deno.env.get(name);
  if (!value) throw new Error(`Falta la variable ${name}`);
  return value;
};

let sql: postgres.Sql | null = null;
function db(): postgres.Sql {
  if (!sql) {
    const url = env('SUPABASE_DB_URL');
    sql = postgres(url, { max: 2, prepare: false, onnotice: () => {}, ...sslFor(url) });
  }
  return sql;
}

function authorized(req: Request): boolean {
  const secret = Deno.env.get('NOTIFY_SECRET') || Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!secret) return false;
  return req.headers.get('Authorization') === `Bearer ${secret}`;
}

Deno.serve(async (req) => {
  if (!authorized(req)) {
    return Response.json({ ok: false, error: 'unauthorized' }, { status: 401 });
  }
  try {
    const url = new URL(req.url);
    const body = req.method === 'POST' ? await req.json().catch(() => ({})) : {};
    const checkStatements = url.searchParams.get('statements') === '1' || Boolean(body?.checkStatements);
    const expoAccessToken = Deno.env.get('EXPO_ACCESS_TOKEN') || undefined;
    const result = await dispatchOutbox(
      db(),
      (messages) => sendViaExpo(messages, expoAccessToken),
      { checkStatements },
    );
    return Response.json({ ok: true, result });
  } catch (e) {
    console.error('send-notifications error', e);
    return Response.json({ ok: false, error: 'internal_error' }, { status: 500 });
  }
});
