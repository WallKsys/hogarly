-- El rol de la función `api`: entra con contraseña, lee lo mismo que authenticated y no saltea RLS.
-- Se crea sin contraseña: en local la pone supabase/seed.sql; en remoto, un script del dueño.
create role hogarly_api login nobypassrls inherit;
grant authenticated to hogarly_api;
-- Las pruebas de las operaciones entran como postgres y pasan a este rol con `set local role`.
grant hogarly_api to postgres with inherit false, set true;

-- Perfil propio: nombre, visibilidad y avisos, solo de la fila propia y activa.
grant update (display_name, visibility, notifications_enabled) on public.household_members to hogarly_api;
create policy members_api_update_own_profile on public.household_members for update to hogarly_api
  using (user_id = (select auth.uid()) and status = 'active')
  with check (user_id = (select auth.uid()) and status = 'active');

-- El perfil pasa a `api` (setMyProfile): la función SQL se va.
drop function public.set_my_profile(text, public.visibility, boolean);
