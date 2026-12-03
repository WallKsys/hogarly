// Prueba HTTP de la función `api` servida en local (`npm run api:serve` en otra terminal).
// Crea un usuario de verdad en Auth con un hogar propio, llama a la función y borra todo al final.
import { execFileSync } from 'node:child_process';
import { createHmac, randomUUID } from 'node:crypto';
import postgres from 'postgres';

const env = Object.fromEntries(execFileSync('npx', ['supabase', 'status', '-o', 'env'], { stdio: ['ignore', 'pipe', 'ignore'] })
  .toString().split('\n').filter((l) => l.includes('='))
  .map((l) => { const i = l.indexOf('='); return [l.slice(0, i), l.slice(i + 1).replace(/^"|"$/g, '')]; }));
const sql = postgres(env.DB_URL, { max: 1, onnotice: () => {} });
const admin = { apikey: env.SERVICE_ROLE_KEY, Authorization: `Bearer ${env.SERVICE_ROLE_KEY}`, 'Content-Type': 'application/json' };

const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
function token(sub, secret = env.JWT_SECRET) {
  const now = Math.floor(Date.now() / 1000);
  const head = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ iss: `${env.API_URL}/auth/v1`, sub, role: 'authenticated', aud: 'authenticated', iat: now, exp: now + 600 })}`;
  return `${head}.${createHmac('sha256', secret).update(head).digest('base64url')}`;
}

async function call(authorization, body) {
  const headers = { apikey: env.ANON_KEY, 'Content-Type': 'application/json', ...(authorization ? { Authorization: authorization } : {}) };
  const response = await fetch(`${env.API_URL}/functions/v1/api`, { method: 'POST', headers, body: JSON.stringify(body) });
  const text = await response.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* se informa abajo */ }
  return { status: response.status, json, text };
}

let failures = 0;
function expectReply(name, reply, status, check) {
  const ok = reply.status === status && check(reply.json);
  if (!ok) failures++;
  console.log(`${ok ? 'ok  ' : 'FALLA'} ${name}: ${reply.status} ${reply.json ? JSON.stringify(reply.json) : reply.text.slice(0, 120)}`);
}
const key = (k) => (json) => json?.ok === false && json.error?.key === k;

const created = await fetch(`${env.API_URL}/auth/v1/admin/users`, {
  method: 'POST', headers: admin, body: JSON.stringify({ email: `smoke-${randomUUID()}@example.test`, email_confirm: true }),
}).then((r) => r.json());
if (!created.id) throw new Error(`No se pudo crear el usuario de prueba: ${JSON.stringify(created)}`);
const user = created.id;
const household = randomUUID();

try {
  await sql`insert into public.households (id, name, currency_code, currency_exponent, time_zone, period_rule)
            values (${household}, 'Prueba de humo', 'ARS', 2, 'America/Argentina/Buenos_Aires', '{"kind":"day_of_month","day":1}')`;
  await sql`insert into public.household_members (household_id, user_id, display_name, role)
            values (${household}, ${user}, 'Humo', 'admin')`;

  const profile = { op: 'setMyProfile', input: { displayName: 'Humo nuevo' } };
  expectReply('sin token', await call(null, profile), 401, key('unauthenticated'));
  // Con verify_jwt (lo normal), la puerta de Supabase la rechaza antes de llegar a la función.
  expectReply('firma falsa', await call(`Bearer ${token(user, 'otra-clave-cualquiera-de-32-caracteres!!')}`, profile), 401,
    (json) => key('unauthenticated')(json) || json?.code === 'UNAUTHORIZED_JWT');
  expectReply('token de anon', await call(`Bearer ${env.ANON_KEY}`, profile), 401, key('unauthenticated'));
  expectReply('operación desconocida', await call(`Bearer ${token(user)}`, { op: 'borrarTodo', input: {} }), 400, key('bad_input'));
  expectReply('setMyProfile', await call(`Bearer ${token(user)}`, profile), 200, (json) => json?.ok === true && json.result === null);
  const [row] = await sql`select display_name from public.household_members where user_id = ${user}`;
  const saved = row?.display_name === 'Humo nuevo';
  if (!saved) failures++;
  console.log(`${saved ? 'ok  ' : 'FALLA'} quedó guardado: ${row?.display_name}`);
  // Carga src/domain/cycles.ts y crea el período de hoy, que el hogar de prueba no tiene.
  expectReply('currentPeriod', await call(`Bearer ${token(user)}`, { op: 'currentPeriod', input: {} }), 200,
    (json) => json?.ok === true && json.result.startsOn <= json.result.today && json.result.today <= json.result.endsOn);
} finally {
  await sql`delete from public.households where id = ${household}`;
  await fetch(`${env.API_URL}/auth/v1/admin/users/${user}`, { method: 'DELETE', headers: admin });
  await sql.end();
}

if (failures) {
  console.error(`${failures} falla(s). ¿Está corriendo \`npm run api:serve\`?`);
  process.exit(1);
}
