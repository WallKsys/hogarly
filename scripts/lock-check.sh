#!/bin/sh
# Leer el período o los resúmenes no espera a que otro suelte el hogar, si no hay nada que crear.
# Usa el hogar y la persona de ejemplo de la base local (supabase/seed.sql).
set -eu
DB=supabase_db_hogarly
HH=$(docker exec $DB psql -U postgres -Atc "select household_id from public.household_members where user_id = '5eed0000-0000-0000-0000-000000000001'")
METHOD=$(docker exec $DB psql -U postgres -Atc "select p.id from public.payment_methods p where p.household_id = '$HH' and p.closing_rule is not null limit 1")
AS_USER="set role authenticated; select set_config('request.jwt.claims', '{\"sub\":\"5eed0000-0000-0000-0000-000000000001\",\"role\":\"authenticated\"}', false); set lock_timeout = '1s';"
# Que ya exista lo de hoy, sin otra sesión en el medio.
docker exec $DB psql -U postgres -q -Atc "$AS_USER select from public.current_period(); select public.prepare_statements('$METHOD');" >/dev/null
# Otra sesión toma el hogar por 4 segundos.
docker exec $DB psql -U postgres -q -c "begin; select from public.households where id = '$HH' for update; select pg_sleep(4); commit;" >/dev/null &
sleep 1
fail=0
docker exec $DB psql -U postgres -q -Atc "$AS_USER select from public.current_period();" >/dev/null 2>&1 && echo "período: no espera" || { echo "período: espera al otro"; fail=1; }
docker exec $DB psql -U postgres -q -Atc "$AS_USER select public.prepare_statements('$METHOD');" >/dev/null 2>&1 && echo "resúmenes: no espera" || { echo "resúmenes: espera al otro"; fail=1; }
wait
exit $fail
