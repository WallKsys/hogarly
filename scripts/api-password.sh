#!/usr/bin/env bash
# Le da una contraseña nueva a `hogarly_api` en el proyecto remoto y la guarda en el secreto
# API_DB_URL de las funciones. No usa la contraseña de `postgres` ni se conecta a la base:
#
#   1. Genera la contraseña y calcula acá su verificador SCRAM (un hash con sal: no sirve para entrar).
#   2. Copia al portapapeles un SQL que controla el rol y le asigna ese verificador. Vos lo pegás
#      y lo corrés en el panel (SQL Editor) y apretás Enter.
#   3. Guarda API_DB_URL con `supabase secrets set`, pasándole el archivo por una tubería
#      (`<(…)`): la contraseña no toca el disco ni aparece en los argumentos de ningún proceso.
#
# Que la función entra con ella se comprueba al desplegar y correr `npm run api:smoke:remote`.
#
#   scripts/api-password.sh            hace todo
#   scripts/api-password.sh --dry-run  muestra los pasos; no genera ni guarda nada
#
# Solo para probarlo: SUPABASE_BIN (en lugar del binario del CLI) y CLIPBOARD_BIN (en lugar de pbcopy).
set -euo pipefail

dry_run=false
case "${1:-}" in
  --dry-run) dry_run=true ;;
  '') ;;
  *) echo "Uso: $0 [--dry-run]" >&2; exit 2 ;;
esac

cd "$(dirname "$0")/.."
for name in SUPABASE_BIN CLIPBOARD_BIN; do
  if [[ -n ${!name:-} ]]; then
    echo "################################################################" >&2
    echo "## AVISO: $name está definida (${!name}). Es solo para pruebas." >&2
    echo "################################################################" >&2
  fi
done

temp=supabase/.temp
if [[ ! -s $temp/project-ref || ! -s $temp/pooler-url ]]; then
  echo "Falta $temp/project-ref o $temp/pooler-url: corré antes \`npx supabase link\`." >&2
  exit 1
fi
ref=$(<"$temp/project-ref")
pooler_host=$(<"$temp/pooler-url")
pooler_host=${pooler_host#*@}
pooler_host=${pooler_host%%[:/]*}
api_user="hogarly_api.$ref"
# `sslmode=require` solo pide cifrado; la función lo sube a verificado: comprueba el certificado del
# pooler contra la raíz de Supabase que lleva adentro (supabase/functions/api/supabaseCa.ts).
url_shape() { printf 'postgresql://%s:%s@%s:6543/postgres?sslmode=require' "$api_user" "$1" "$pooler_host"; }

# El binario del CLI, sin el envoltorio de npm: ese lanza el binario cerrando los descriptores
# heredados, y `--env-file <(…)` llegaría vacío (EBADF).
if [[ -n ${SUPABASE_BIN:-} ]]; then
  # shellcheck disable=SC2206 # puede traer argumentos
  supabase_cmd=($SUPABASE_BIN)
else
  cli=$(node -p "const p = require('path');
    p.join(p.dirname(require.resolve('@supabase/cli-' + process.platform + '-' + process.arch + '/package.json')), 'bin', 'supabase')" 2>/dev/null) ||
    { echo 'No encuentro el CLI de Supabase en node_modules: corré `npm install`.' >&2; exit 1; }
  supabase_cmd=("$cli")
fi
clipboard=${CLIPBOARD_BIN:-pbcopy}

echo "Proyecto: $ref"
echo "Secreto que queda: API_DB_URL=$(url_shape '****')"

if $dry_run; then
  echo '[prueba] Generaría la contraseña (openssl rand -hex 32) y su verificador SCRAM, acá.'
  echo "[prueba] Copiaría con $clipboard: do \$hogarly\$ … controla hogarly_api … alter role hogarly_api with password 'SCRAM-SHA-256\$4096:****' … \$hogarly\$;"
  echo '[prueba] Esperaría a que lo corras en el panel (SQL Editor) y aprietes Enter.'
  echo "[prueba] Guardaría el secreto con: ${supabase_cmd[*]} secrets set --env-file <(…) --remote=$ref --yes"
  echo 'Prueba terminada: no generé ni guardé nada.'
  exit 0
fi

password='' verifier='' statement=''
cleanup() { password='' verifier='' statement=''; }
trap cleanup EXIT
trap 'exit 130' INT TERM HUP

# 1. La contraseña (hex: no hay que codificarla en la URL) y su verificador, que es lo único que va
#    a la base. La contraseña llega a node por la entrada estándar (printf es interno de bash).
password=$(openssl rand -hex 32)
[[ $password =~ ^[0-9a-f]{64}$ ]] || { echo 'openssl no dio una contraseña válida.' >&2; exit 1; }
verifier=$(printf '%s' "$password" | node --input-type=module -e "
import { createHash, createHmac, pbkdf2Sync, randomBytes } from 'node:crypto';
const chunks = [];
for await (const chunk of process.stdin) chunks.push(chunk);
// Lo mismo que guarda la base con password_encryption = scram-sha-256 (RFC 5802 / 7677).
const salt = randomBytes(16);
const iterations = 4096;
const salted = pbkdf2Sync(Buffer.concat(chunks), salt, iterations, 32, 'sha256');
const hmac = (key, text) => createHmac('sha256', key).update(text).digest();
const storedKey = createHash('sha256').update(hmac(salted, 'Client Key')).digest();
const serverKey = hmac(salted, 'Server Key');
console.log('SCRAM-SHA-256\$' + iterations + ':' + salt.toString('base64') + '\$' + storedKey.toString('base64') + ':' + serverKey.toString('base64'));
")
[[ $verifier =~ ^SCRAM-SHA-256\$4096:[A-Za-z0-9+/=]+\$[A-Za-z0-9+/=]+:[A-Za-z0-9+/=]+$ ]] ||
  { echo 'No pude calcular el verificador.' >&2; exit 1; }

# 2. El SQL: si el rol no existe o tiene más permisos de los que debe, corta sin cambiar nada.
statement="do \$hogarly\$
declare r record;
begin
  select rolcanlogin, rolsuper, rolbypassrls, rolcreaterole, rolreplication into r
    from pg_roles where rolname = 'hogarly_api';
  if not found then
    raise exception 'No existe hogarly_api: falta aplicar las migraciones (db push)';
  end if;
  if not r.rolcanlogin or r.rolsuper or r.rolbypassrls or r.rolcreaterole or r.rolreplication
     or exists (select 1 from pg_roles g where g.rolname in ('postgres', 'service_role', 'supabase_admin')
                and pg_has_role('hogarly_api', g.oid, 'member')) then
    raise exception 'hogarly_api tiene más permisos de los que debe: no le pongo contraseña';
  end if;
  alter role hogarly_api with password '$verifier';
end
\$hogarly\$;"

if command -v "$clipboard" >/dev/null 2>&1 && printf '%s\n' "$statement" | "$clipboard"; then
  echo 'Copié al portapapeles el SQL que controla hogarly_api y le asigna la contraseña nueva.'
  echo '(Trae solo el verificador, no la contraseña.)'
else
  echo 'No pude usar el portapapeles. Copiá este SQL (trae solo el verificador, no la contraseña):'
  echo
  printf '%s\n' "$statement"
  echo
fi
echo "Pegalo en el panel → SQL Editor del proyecto $ref y corrélo."
echo 'Si dice "Success. No rows returned", volvé acá y apretá Enter. Si da error, cortá con Ctrl+C.'

# 3. Esperar al dueño.
if [[ -t 0 ]]; then
  IFS= read -r -p 'Enter cuando lo hayas corrido: ' _ || exit 1
elif ! IFS= read -r _; then
  echo 'No llegó la confirmación. Corré el script en una terminal (no con `!`). No guardé nada.' >&2
  exit 1
fi
if [[ $clipboard == pbcopy ]] && command -v pbcopy >/dev/null 2>&1; then printf '' | pbcopy; fi

# 4. Guardar el secreto.
if ! "${supabase_cmd[@]}" secrets set --env-file <(printf 'API_DB_URL=%s\n' "$(url_shape "$password")") \
     --remote="$ref" --yes >/dev/null; then
  echo 'No pude guardar el secreto. Si ya corriste el SQL, la contraseña del rol cambió: volvé a correr el script.' >&2
  exit 1
fi
echo 'Secreto API_DB_URL guardado.'
echo 'Ahora: npx supabase functions deploy api, y npm run api:smoke:remote para probar que entra.'
