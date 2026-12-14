#!/usr/bin/env bash
# Copia de la base remota a esta Mac. Lleva datos personales: queda fuera del repo y solo la lee tu usuario.
# Uso: scripts/backup.sh   (otra carpeta: HOGARLY_BACKUP_DIR=/ruta scripts/backup.sh)
# Necesita Docker abierto y la CLI enlazada al proyecto (`npx supabase link`).
set -euo pipefail
cd "$(dirname "$0")/.."
umask 077

root="${HOGARLY_BACKUP_DIR:-$HOME/Backups/hogarly}"
dest="$root/$(date +%Y-%m-%d-%H%M%S)"
partial="$dest.incompleta"
mkdir -p "$partial"
# Una copia a medias no se confunde con una buena: se borra si algo falla.
trap 'rm -rf "$partial"' EXIT

npx supabase db dump --remote --role-only -f "$partial/roles.sql"
npx supabase db dump --remote -f "$partial/schema.sql"
npx supabase db dump --remote --data-only --use-copy --schema auth,public,private -f "$partial/data.sql"
git rev-parse HEAD > "$partial/commit.txt"

# Sin hogares o sin cuentas, la copia no sirve para nada.
for table in '"public"."households"' '"auth"."users"'; do
  grep -q "^COPY $table " "$partial/data.sql" || { echo "La copia no trae $table: no se guarda." >&2; exit 1; }
done

mv "$partial" "$dest"
trap - EXIT
echo "Copia guardada en $dest ($(du -sh "$dest" | cut -f1))"
