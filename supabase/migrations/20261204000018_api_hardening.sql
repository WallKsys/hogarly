-- Ajustes de la revisión final de la fase 3a: límites de tiempo para el rol de la función,
-- invitaciones más angostas y secuencias nuevas en public sin permisos para la app.

-- ---------------------------------------------------------------------------
-- hogarly_api no hereda los límites de authenticated (la configuración de un rol no se hereda).
-- Sin ellos, un bloqueo trabado o una función cortada a mitad de transacción retendrían una de
-- las pocas conexiones del pool, y el bloqueo, hasta el límite de la Edge Function.
-- Valen al entrar: el pooler abre sus conexiones como hogarly_api.
-- ---------------------------------------------------------------------------
alter role hogarly_api set statement_timeout = '8s';
alter role hogarly_api set lock_timeout = '5s';
alter role hogarly_api set idle_in_transaction_session_timeout = '15s';

-- ---------------------------------------------------------------------------
-- Invitaciones: las políticas de update se suman (permisivas), así que anular (cualquier
-- invitación de mi hogar) dejaba además poner o borrar accepted_at. Anular, solo una sin usar,
-- y que siga sin usar; aceptar, solo marcándola aceptada.
-- ---------------------------------------------------------------------------
drop policy invitations_api_revoke on public.household_invitations;
create policy invitations_api_revoke on public.household_invitations for update to hogarly_api
  using (household_id = (select private.my_household_id()) and accepted_at is null)
  with check (household_id = (select private.my_household_id()) and accepted_at is null);

drop policy invitations_api_accept on public.household_invitations;
create policy invitations_api_accept on public.household_invitations for update to hogarly_api
  using (email = (select private.my_email()) and accepted_at is null and revoked_at is null)
  with check (email = (select private.my_email()) and household_id = (select private.my_household_id())
              and accepted_at is not null);

-- ---------------------------------------------------------------------------
-- Secuencias: las que creen las migraciones (dueño postgres) en public ya no les dan nextval ni
-- setval a la app. Con las tablas y las funciones ya se hizo en la primera migración. Las de
-- supabase_admin no se pueden cambiar desde acá (postgres no es miembro), y las migraciones no
-- crean objetos con ese dueño.
-- ---------------------------------------------------------------------------
alter default privileges for role postgres in schema public revoke all on sequences from anon, authenticated;
