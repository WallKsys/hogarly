// Prueba de humo de la función `api`, la misma en local y en remoto. Usa una cuenta descartable:
// la crea por la API de administración de Auth, saca una sesión de verdad (enlace mágico generado
// por administración y verificado, sin mandar ningún email), crea un hogar por la función, llama
// a varias operaciones y al final borra el hogar (con todo lo suyo, en cascada) y la cuenta.
// Las claves no se imprimen nunca.
import { randomBytes, randomUUID, createHmac } from 'node:crypto';

const b64 = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
const headerOf = (jwt) => JSON.parse(Buffer.from(jwt.split('.')[0], 'base64url').toString());

/** Encabezados de administración: las claves nuevas (`sb_secret_…`) van solo en `apikey`. */
const adminHeaders = (key) => ({
  apikey: key,
  ...(key.startsWith('sb_') ? {} : { Authorization: `Bearer ${key}` }),
  'Content-Type': 'application/json',
});

async function json(response) {
  const text = await response.text();
  try { return JSON.parse(text); } catch { return { text: text.slice(0, 200) }; }
}

/**
 * @param {{ url: string, anonKey: string, serviceKey: string, expectAlg?: string, label: string }} options
 * @returns {Promise<number>} cuántas comprobaciones fallaron
 */
export async function runSmoke({ url, anonKey, serviceKey, expectAlg, label }) {
  const admin = adminHeaders(serviceKey);
  let failures = 0;
  let aborted = false;
  const report = (ok, name, detail) => {
    if (!ok) failures++;
    console.log(`${ok ? 'ok  ' : 'FALLA'} ${name}${detail ? `: ${detail}` : ''}`);
  };

  // La llamada en curso: la limpieza la espera, para no borrar antes de que un createHousehold termine.
  let inflight = Promise.resolve();
  const track = (promise) => { inflight = promise.catch(() => {}); return promise; };

  async function call(authorization, body) {
    if (aborted) throw new Error('prueba cortada');
    const headers = { apikey: anonKey, 'Content-Type': 'application/json', ...(authorization ? { Authorization: authorization } : {}) };
    return track((async () => {
      const response = await fetch(`${url}/functions/v1/api`, { method: 'POST', headers, body: JSON.stringify(body) });
      return { status: response.status, json: await json(response) };
    })());
  }
  const show = (reply) => `${reply.status} ${JSON.stringify(reply.json).slice(0, 160)}`;
  const expectReply = (name, reply, status, check) => report(reply.status === status && check(reply.json), name, show(reply));
  const key = (k) => (body) => body?.ok === false && body.error?.key === k;
  // 401 de la función, o de la puerta de Supabase (verify_jwt) antes de llegar a ella.
  const rejected = (name, reply) => {
    const byApi = key('unauthenticated')(reply.json);
    const byGateway = reply.json?.ok === undefined;
    report(reply.status === 401 && (byApi || byGateway), name, `${show(reply)} (${byApi ? 'la función' : 'la puerta'})`);
  };

  console.log(`Prueba de humo de api en ${label}`);
  const email = `smoke-${randomUUID()}@example.test`;
  const created = await json(await fetch(`${url}/auth/v1/admin/users`, {
    method: 'POST', headers: admin, body: JSON.stringify({ email, email_confirm: true }),
  }));
  if (!created.id) throw new Error(`No se pudo crear la cuenta de prueba: ${JSON.stringify(created).slice(0, 200)}`);
  const user = created.id;
  const household = randomUUID();
  console.log(`Creada la cuenta de prueba ${email} (${user})`);

  // Una sola limpieza, aunque la pidan el final normal y una señal a la vez. Cada paso en su
  // propio try: si uno falla, los demás igual se intentan.
  let cleaning = null;
  const cleanup = () => (cleaning ??= (async () => {
    await Promise.race([inflight, new Promise((resolve) => setTimeout(resolve, 15000).unref())]);
    try {
      // service_role saltea RLS y conserva sus permisos: borra el hogar y, en cascada, todo lo suyo.
      const gone = await fetch(`${url}/rest/v1/households?id=eq.${household}`, {
        method: 'DELETE', headers: { ...admin, Prefer: 'return=representation' },
      });
      const rows = await json(gone);
      if (!gone.ok) failures++;
      console.log(gone.ok
        ? `Borrado el hogar ${household} (${Array.isArray(rows) && rows.length ? 'con todo lo suyo, en cascada' : 'no llegó a crearse'})`
        : `NO se pudo borrar el hogar ${household}: ${gone.status} ${JSON.stringify(rows).slice(0, 160)}`);
    } catch (e) {
      failures++;
      console.log(`NO se pudo borrar el hogar ${household}: ${e.message}`);
    }
    try {
      const deleted = await fetch(`${url}/auth/v1/admin/users/${user}`, { method: 'DELETE', headers: admin });
      if (!deleted.ok) failures++;
      console.log(deleted.ok ? `Borrada la cuenta ${user}` : `NO se pudo borrar la cuenta ${user}: ${deleted.status}`);
    } catch (e) {
      failures++;
      console.log(`NO se pudo borrar la cuenta ${user}: ${e.message}`);
    }
    try {
      const left = await json(await fetch(`${url}/rest/v1/households?id=eq.${household}&select=id`, { headers: admin }));
      const lookup = await fetch(`${url}/auth/v1/admin/users/${user}`, { headers: admin });
      report(Array.isArray(left) && left.length === 0 && lookup.status === 404, 'no quedó nada de la prueba',
        `hogares ${Array.isArray(left) ? left.length : '?'}, cuenta ${lookup.status}`);
    } catch (e) {
      report(false, 'no quedó nada de la prueba', `no se pudo controlar: ${e.message}`);
    }
  })());
  // Con una señal: la prueba deja de llamar (aborted) y se limpia antes de salir.
  const codes = { SIGINT: 130, SIGTERM: 143, SIGHUP: 129 };
  const onSignal = (signal) => {
    aborted = true;
    console.log(`Cortada (${signal}): limpio y salgo.`);
    cleanup().finally(() => process.exit(codes[signal]));
  };
  for (const signal of Object.keys(codes)) process.once(signal, onSignal);

  try {
    // Una sesión de verdad, emitida por Auth: con la firma que use el proyecto (ES256 en el remoto).
    const link = await json(await fetch(`${url}/auth/v1/admin/generate_link`, {
      method: 'POST', headers: admin, body: JSON.stringify({ type: 'magiclink', email }),
    }));
    const tokenHash = link.hashed_token ?? link.properties?.hashed_token;
    if (!tokenHash) throw new Error(`generate_link no devolvió hashed_token: ${JSON.stringify(link).slice(0, 200)}`);
    const session = await json(await fetch(`${url}/auth/v1/verify`, {
      method: 'POST', headers: { apikey: anonKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: 'magiclink', token_hash: tokenHash }),
    }));
    if (!session.access_token) throw new Error(`verify no devolvió una sesión: ${JSON.stringify(session).slice(0, 200)}`);
    const jwt = session.access_token;
    const alg = headerOf(jwt).alg;
    report(!expectAlg || alg === expectAlg, 'sesión de Auth', `firmada con ${alg}${expectAlg ? ` (se espera ${expectAlg})` : ''}`);
    const bearer = `Bearer ${jwt}`;

    const profile = { op: 'setMyProfile', input: { displayName: 'Humo nuevo' } };
    rejected('sin token', await call(null, profile));
    const [head, payload] = jwt.split('.');
    rejected('firma cambiada', await call(`Bearer ${head}.${payload}.${randomBytes(64).toString('base64url')}`, profile));
    const forgedHead = `${b64({ alg: 'HS256', typ: 'JWT' })}.${payload}`;
    const forged = `${forgedHead}.${createHmac('sha256', randomBytes(32)).update(forgedHead).digest('base64url')}`;
    rejected('token HS256 inventado', await call(`Bearer ${forged}`, profile));
    rejected('clave anon como token', await call(`Bearer ${anonKey}`, profile));
    expectReply('operación desconocida', await call(bearer, { op: 'borrarTodo', input: {} }), 400, key('bad_input'));
    expectReply('campo de más', await call(bearer, { op: 'currentPeriod', input: { extra: 1 } }), 400, key('bad_input'));
    expectReply('sin hogar todavía', await call(bearer, { op: 'currentPeriod', input: {} }), 403, key('no_household'));

    // La primera escritura: prueba que la función entra a la base con API_DB_URL.
    expectReply('createHousehold', await call(bearer, { op: 'createHousehold', input: {
      id: household, name: 'Prueba de humo', currencyCode: 'ARS', currencyExponent: 2,
      timeZone: 'America/Argentina/Buenos_Aires', periodRule: { kind: 'day_of_month', day: 1 },
      defaultVisibility: 'open', splitBasis: 'equal', displayName: 'Humo', myWeight: 1,
      unconnected: [], categories: ['Comida'], cashName: 'Efectivo',
    } }), 200, (body) => body?.ok === true && body.result?.householdId === household);
    expectReply('setMyProfile', await call(bearer, profile), 200, (body) => body?.ok === true && body.result === null);
    // Releído como lo hace la app: con la sesión, por la API de datos y con RLS.
    if (aborted) throw new Error('prueba cortada');
    const read = await track(fetch(`${url}/rest/v1/household_members?select=display_name&user_id=eq.${user}`, {
      headers: { apikey: anonKey, Authorization: bearer },
    }));
    const rows = await json(read);
    report(read.ok && rows?.[0]?.display_name === 'Humo nuevo', 'quedó guardado', `${read.status} ${JSON.stringify(rows).slice(0, 120)}`);
    expectReply('currentPeriod', await call(bearer, { op: 'currentPeriod', input: {} }), 200,
      (body) => body?.ok === true && body.result.startsOn <= body.result.today && body.result.today <= body.result.endsOn);
  } catch (e) {
    report(false, 'la prueba se cortó', e.message);
  } finally {
    await cleanup();
    for (const signal of Object.keys(codes)) process.off(signal, onSignal);
  }
  return failures;
}
