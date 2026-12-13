#!/usr/bin/env bash
# Prepara la tarea que manda los avisos sola (migración `scheduled_notices`): genera un secreto y lo
# guarda en los dos lugares que tienen que coincidir.
#
#   1. Copia al portapapeles un SQL que guarda en Vault la dirección de la función y el secreto. Vos lo
#      pegás y lo corrés en el panel (SQL Editor) y apretás Enter.
#   2. Guarda el mismo secreto como NOTIFY_SECRET de las funciones, pasándole el archivo por una
#      tubería: no toca el disco ni aparece en los argumentos de ningún proceso.
#
#   scripts/notify-secret.sh            hace todo
#   scripts/notify-secret.sh --dry-run  muestra los pasos; no genera ni guarda nada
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
ref_file=supabase/.temp/project-ref
if [[ ! -s $ref_file ]]; then
  echo "Falta $ref_file: corré antes \`npx supabase link\`." >&2
  exit 1
fi
ref=$(<"$ref_file")
url="https://$ref.supabase.co/functions/v1/send-notifications"

# El binario del CLI, sin el envoltorio de npm: ese cierra los descriptores heredados y
# `--env-file <(…)` llegaría vacío.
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
if $dry_run; then
  echo "[prueba] Generaría un secreto, copiaría el SQL que lo guarda en Vault junto con $url"
  echo "[prueba] y lo guardaría como NOTIFY_SECRET con: ${supabase_cmd[*]} secrets set --env-file <(…)"
  exit 0
fi

secret='' statement=''
cleanup() { secret='' statement=''; }
trap cleanup EXIT
trap 'exit 130' INT TERM HUP

secret=$(openssl rand -hex 32)
[[ $secret =~ ^[0-9a-f]{64}$ ]] || { echo 'openssl no dio un secreto válido.' >&2; exit 1; }
statement="delete from vault.secrets where name in ('notify_url', 'notify_secret');
select vault.create_secret('$url', 'notify_url');
select vault.create_secret('$secret', 'notify_secret');"

if ! printf '%s\n' "$statement" | "$clipboard"; then
  echo 'No pude usar el portapapeles. No guardé nada.' >&2
  exit 1
fi
echo 'Copié al portapapeles un SQL de 3 líneas (trae el secreto: no lo pegues en otro lado).'
echo "Pegalo en el panel → SQL Editor del proyecto $ref y corrélo."
echo 'Si muestra una fila sin errores, volvé acá y apretá Enter. Si da error, cortá con Ctrl+C.'
if [[ -t 0 ]]; then
  IFS= read -r -p 'Enter cuando lo hayas corrido: ' _ || exit 1
elif ! IFS= read -r _; then
  echo 'No llegó la confirmación. Corré el script en una terminal (no con `!`). No guardé nada en las funciones.' >&2
  exit 1
fi
if [[ $clipboard == pbcopy ]]; then printf '' | pbcopy; fi

if ! "${supabase_cmd[@]}" secrets set --env-file <(printf 'NOTIFY_SECRET=%s\n' "$secret") --remote="$ref" --yes >/dev/null; then
  echo 'No pude guardar el secreto de las funciones. Volvé a correr el script.' >&2
  exit 1
fi
echo 'Listo: la tarea corre a los 5 minutos de cada hora.'
