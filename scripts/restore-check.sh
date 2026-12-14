#!/usr/bin/env bash
# Comprueba que una copia sirve: levanta una base aparte y descartable, le pone las migraciones del repo,
# carga los datos y compara cuántas filas quedaron con las que trae el archivo.
# Uso: scripts/restore-check.sh ~/Backups/hogarly/<fecha>
# No toca la base local de desarrollo ni el remoto. Tarda unos minutos.
set -euo pipefail
repo="$(cd "$(dirname "$0")/.." && pwd)"
backup="$(cd "${1:?falta la carpeta de la copia}" && pwd)"
[ -s "$backup/data.sql" ] || { echo "No hay data.sql en $backup" >&2; exit 1; }

work="$(mktemp -d)"
mkdir -p "$work/supabase"
cp -R "$repo/supabase/migrations" "$repo/supabase/functions" "$work/supabase/"
# Otro nombre y otros puertos: convive con la base local de siempre.
sed -e 's/"project_id": "hogarly"/"project_id": "hogarly-restore"/' -e 's/543\([0-9][0-9]\)/553\1/g' \
  "$repo/supabase/config.jsonc" > "$work/supabase/config.jsonc"
grep -q '"hogarly-restore"' "$work/supabase/config.jsonc" || { echo "No pude renombrar el proyecto: no sigo." >&2; exit 1; }

stop() { (cd "$work" && npx --prefix "$repo" supabase stop --no-backup >/dev/null 2>&1) || true; rm -rf "$work"; }
trap stop EXIT

(cd "$work" && npx --prefix "$repo" supabase start -x studio,imgproxy,edge-runtime,logflare,vector,realtime,postgrest,mailpit,postgres-meta,supavisor)

db() { docker exec -i supabase_db_hogarly-restore psql -U postgres -d postgres -v ON_ERROR_STOP=1 -q "$@"; }
db --single-transaction < "$backup/data.sql" >/dev/null

# Filas por tabla según el archivo: lo que hay entre "COPY ..." y "\.".
expected="$(awk '/^COPY "/ { t=$2; gsub(/"/, "", t); n=0; inside=1; next } inside && /^\\\.$/ { print t, n; inside=0; next } inside { n++ }' "$backup/data.sql")"
bad=0; tables=0; rows=0
while read -r table count; do
  case "$table" in public.*|private.*|auth.users|auth.identities) ;; *) continue ;; esac
  got="$(db -At -c "select count(*) from $table" < /dev/null)"
  tables=$((tables + 1)); rows=$((rows + got))
  [ "$got" = "$count" ] || { echo "$table: la copia trae $count y quedaron $got" >&2; bad=1; }
done <<< "$expected"

[ "$bad" = 0 ] || { echo "La copia NO se restaura completa." >&2; exit 1; }
echo "La copia sirve: $rows filas en $tables tablas."
