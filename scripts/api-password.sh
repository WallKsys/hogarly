#!/usr/bin/env bash
# Le da una contraseña nueva a `hogarly_api` en el proyecto remoto y la guarda en el secreto
# API_DB_URL de las funciones. La contraseña no se muestra, no se escribe en el repo y no pasa por
# argumentos de ningún proceso: se genera acá, va a la base como verificador SCRAM (la base nunca
# recibe el texto) y al secreto por un archivo temporal que solo lee tu usuario y se borra al salir.
#
#   scripts/api-password.sh            hace todo
#   scripts/api-password.sh --dry-run  muestra los pasos, sin conectarse ni guardar nada
#
# Pide la conexión de administrador (la de `postgres`, del gestor de contraseñas): la URL entera o
# solo la contraseña, que se usa con el pooler de sesión de supabase/.temp/pooler-url.
# Para probarlo en local: SUPABASE_BIN (en lugar de `npx supabase`), SESSION_POOLER_URL (en lugar
# del pooler de sesión) y API_DB_HOST, API_DB_PORT y API_DB_USER (en lugar del de transacciones).
set -euo pipefail

dry_run=false
case "${1:-}" in
  --dry-run) dry_run=true ;;
  '') ;;
  *) echo "Uso: $0 [--dry-run]" >&2; exit 2 ;;
esac

cd "$(dirname "$0")/.."
temp=supabase/.temp
if [[ ! -s $temp/project-ref || ! -s $temp/pooler-url ]]; then
  echo "Falta $temp/project-ref o $temp/pooler-url: corré antes \`npx supabase link\`." >&2
  exit 1
fi
ref=$(<"$temp/project-ref")
session_url=${SESSION_POOLER_URL:-$(<"$temp/pooler-url")}
pooler_host=${session_url#*@}
pooler_host=${pooler_host%%[:/]*}
api_host=${API_DB_HOST:-$pooler_host}
api_port=${API_DB_PORT:-6543}
api_user=${API_DB_USER:-hogarly_api.$ref}
supabase_bin=${SUPABASE_BIN:-npx supabase}

admin='' password='' secret_file=''
cleanup() {
  [[ -n $secret_file ]] && rm -f "$secret_file"
  admin='' password='' secret_file=''
}
trap cleanup EXIT
trap 'exit 130' INT TERM HUP

echo "Proyecto: $ref"
echo "Secreto que queda: API_DB_URL=postgresql://$api_user:****@$api_host:$api_port/postgres"

# 1. La conexión de administrador, sin eco.
if [[ -t 0 ]]; then
  read -r -s -p 'Conexión de administrador (URL de postgres o su contraseña; no se muestra): ' admin
  echo
elif ! IFS= read -r admin; then
  admin=''
fi
if [[ -z $admin ]]; then
  echo 'No llegó la conexión de administrador. Corré el script en una terminal (no con `!`).' >&2
  exit 1
fi

# 2. La contraseña nueva: hex, así no hay que codificarla en la URL.
password=$(openssl rand -hex 32)
[[ $password =~ ^[0-9a-f]{64}$ ]] || { echo 'openssl no dio una contraseña válida.' >&2; exit 1; }

# 3. El archivo del secreto: solo tu usuario lo lee, y se borra al salir (también si algo falla).
secret_file=$(umask 077 && mktemp "${TMPDIR:-/tmp}/hogarly-api-secret.XXXXXX")
printf 'API_DB_URL=postgresql://%s:%s@%s:%s/postgres\n' "$api_user" "$password" "$api_host" "$api_port" >"$secret_file"

if $dry_run; then
  echo '[prueba] Me conectaría como administrador y controlaría que hogarly_api exista, entre y no saltee RLS.'
  echo '[prueba] Le asignaría la contraseña nueva (como verificador SCRAM) y probaría entrar con ella.'
  echo "[prueba] Guardaría el secreto con: $supabase_bin secrets set --env-file <archivo temporal> --remote=$ref --yes"
  echo "[prueba] Archivo temporal: $(wc -l <"$secret_file" | tr -d ' ') línea, permisos $(stat -f %Lp "$secret_file" 2>/dev/null || stat -c %a "$secret_file"); se borra al salir."
  echo 'Prueba terminada: no me conecté ni guardé nada.'
  exit 0
fi

# 4. Asignarla y probarla. Los datos van por la entrada estándar de node (printf es interno de
#    bash: no aparece en `ps`), nunca por argumentos ni variables de entorno.
node_script=$(cat <<'NODE'
import { createHash, createHmac, pbkdf2Sync, randomBytes } from 'node:crypto';
import postgres from 'postgres';

const chunks = [];
for await (const chunk of process.stdin) chunks.push(chunk);
const [admin, password, sessionUrl, apiUser, apiHost, apiPort] = Buffer.concat(chunks).toString().split('\n');
const local = (host) => ['127.0.0.1', 'localhost', '::1'].includes(host);
const quiet = { max: 1, onnotice: () => {}, connect_timeout: 15 };

// La URL de administrador entera, o solo la contraseña con el pooler de sesión.
function adminOptions() {
  if (/^postgres(ql)?:\/\//.test(admin)) {
    const host = new URL(admin).hostname;
    return [admin, { ...quiet, ssl: local(host) ? false : 'require' }];
  }
  const url = new URL(sessionUrl);
  return [{ ...quiet, host: url.hostname, port: Number(url.port || 5432), database: url.pathname.slice(1) || 'postgres',
            username: decodeURIComponent(url.username), password: admin, ssl: local(url.hostname) ? false : 'require' }];
}

// Lo mismo que guarda la base con password_encryption = scram-sha-256 (RFC 5802 / 7677).
function scramVerifier(secret) {
  const salt = randomBytes(16);
  const iterations = 4096;
  const salted = pbkdf2Sync(secret, salt, iterations, 32, 'sha256');
  const hmac = (key, text) => createHmac('sha256', key).update(text).digest();
  const storedKey = createHash('sha256').update(hmac(salted, 'Client Key')).digest();
  const serverKey = hmac(salted, 'Server Key');
  return `SCRAM-SHA-256$${iterations}:${salt.toString('base64')}$${storedKey.toString('base64')}:${serverKey.toString('base64')}`;
}

const fail = (message) => { console.error(message); process.exit(1); };
let sql;
try {
  sql = postgres(...adminOptions());
} catch {
  fail('La conexión de administrador no es una URL válida.'); // sin el detalle: lo trae entero
}
try {
  const [role] = await sql`select rolcanlogin, rolbypassrls, rolsuper from pg_roles where rolname = 'hogarly_api'`;
  if (!role) fail('No existe el rol hogarly_api: falta aplicar las migraciones (db push).');
  if (role.rolsuper || role.rolbypassrls) fail('hogarly_api saltea RLS: no le asigno contraseña. Revisá la migración.');
  if (!role.rolcanlogin) fail('hogarly_api no puede entrar (nologin): revisá la migración.');
  const verifier = scramVerifier(password);
  if (!/^SCRAM-SHA-256\$\d+:[A-Za-z0-9+/=]+\$[A-Za-z0-9+/=]+:[A-Za-z0-9+/=]+$/.test(verifier)) fail('Verificador inválido.');
  await sql.unsafe(`alter role hogarly_api with password '${verifier}'`);
  console.log('Contraseña asignada a hogarly_api.');
} catch (e) {
  fail(`No pude asignar la contraseña: ${e.code ?? ''} ${e.message}`);
} finally {
  await sql.end({ timeout: 5 });
}

// Entrar con la conexión que va a usar la función (el pooler tarda un poco en ver la contraseña).
const api = postgres({ ...quiet, host: apiHost, port: Number(apiPort), database: 'postgres', username: apiUser,
                       password, prepare: false, ssl: local(apiHost) ? false : 'require' });
let lastError;
for (let attempt = 1; attempt <= 5; attempt++) {
  try {
    const [me] = await api`select current_user as name, (select rolbypassrls from pg_roles where rolname = current_user) as bypass`;
    if (me.name !== 'hogarly_api' || me.bypass) fail(`Entré como ${me.name} (bypassrls: ${me.bypass}): no guardo el secreto.`);
    console.log(`Entré como hogarly_api por ${apiHost}:${apiPort}.`);
    lastError = undefined;
    break;
  } catch (e) {
    lastError = e;
    await new Promise((r) => setTimeout(r, 2000 * attempt));
  }
}
await api.end({ timeout: 5 });
if (lastError) fail(`No pude entrar como hogarly_api con la contraseña nueva: ${lastError.code ?? ''} ${lastError.message}`);
NODE
)
printf '%s\n%s\n%s\n%s\n%s\n%s\n' "$admin" "$password" "$session_url" "$api_user" "$api_host" "$api_port" |
  node --input-type=module -e "$node_script"
admin=''

# 5. Guardar el secreto.
# shellcheck disable=SC2086 # SUPABASE_BIN puede traer argumentos (`npx supabase`).
if ! $supabase_bin secrets set --env-file "$secret_file" --remote="$ref" --yes >/dev/null; then
  echo 'No pude guardar el secreto. La contraseña de hogarly_api ya cambió: volvé a correr el script.' >&2
  exit 1
fi
echo 'Secreto API_DB_URL guardado.'
echo 'Listo. La función la usa desde su próximo arranque, sin volver a desplegarla.'
