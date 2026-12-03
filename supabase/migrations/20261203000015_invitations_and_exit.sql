-- Invitaciones y salida pasan a `api` (createInvitation, revokeInvitation, acceptInvitation,
-- invitations, leaveHousehold). Las reglas están en TypeScript; la base guarda las políticas
-- angostas de quien todavía no es miembro. preview_invitation queda en SQL (lee lo que quien llama
-- no ve y no decide nada). require_admin, require_member y my_household_member quedan mientras
-- los usen las funciones de medios (tarea 6).

-- ---------------------------------------------------------------------------
-- Mi email de Google, o nada sin sesión: lo usan las políticas, que no deben fallar. La falta de
-- sesión la avisa preview_invitation, como antes.
-- ---------------------------------------------------------------------------
create or replace function private.my_email()
returns text language sql stable security definer set search_path = '' as $$
  select private.google_email(auth.uid());
$$;

create or replace function public.preview_invitation()
returns table (id uuid, household_name text, invited_by text)
language plpgsql stable security definer set search_path = '' as $$
declare
  my_email text;
begin
  if auth.uid() is null then
    raise exception 'Hace falta iniciar sesión' using errcode = '28000';
  end if;
  my_email := private.my_email();
  return query
  select i.id, h.name, m.display_name
    from public.household_invitations i
    join public.households h on h.id = i.household_id
    join public.household_members m on m.id = i.created_by_member_id
   where i.email = my_email and i.accepted_at is null and i.revoked_at is null and i.expires_at > now()
   order by i.created_at desc;
end $$;

-- Mis invitaciones vigentes, si todavía no tengo hogar: lo único que ve y usa quien está por
-- entrar. Con hogar, nada (para entrar a otro, primero sale del suyo).
create function private.my_open_invitations()
returns setof public.household_invitations language sql stable security definer set search_path = '' as $$
  select i.* from public.household_invitations i
   where private.my_household_id() is null and i.email = private.my_email()
     and i.accepted_at is null and i.revoked_at is null and i.expires_at > now();
$$;

-- Si ese email es de alguien activo de mi hogar: al invitar, sin mostrar emails ajenos.
create function private.email_in_my_household(p_email text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.household_members m
                  where m.household_id = private.my_household_id() and m.status = 'active'
                    and private.google_email(m.user_id) = lower(btrim(p_email)));
$$;

revoke all on function private.my_open_invitations(), private.email_in_my_household(text) from public, anon, authenticated;
grant execute on function private.my_email(), private.my_open_invitations(), private.email_in_my_household(text) to hogarly_api;

-- ---------------------------------------------------------------------------
-- Quien todavía no es miembro: sus invitaciones, el hogar al que lo invitan (para leer cómo entra y
-- bloquearlo, nunca cambiarlo) y el perfil que reclama.
-- ---------------------------------------------------------------------------
create policy invitations_api_read_mine on public.household_invitations for select to hogarly_api
  using (id in (select i.id from private.my_open_invitations() i));
create policy households_api_read_invited on public.households for select to hogarly_api
  using (id in (select i.household_id from private.my_open_invitations() i));
create policy households_api_lock_invited on public.households for update to hogarly_api
  using (id in (select i.household_id from private.my_open_invitations() i))
  with check (false);
create policy members_api_read_claimable on public.household_members for select to hogarly_api
  using ((household_id, id) in (select i.household_id, i.member_id from private.my_open_invitations() i));

-- Entrar como alguien nuevo: mi fila, al hogar y con el rol de una invitación que no reclama perfil.
create policy members_api_join on public.household_members for insert to hogarly_api
  with check (user_id = (select auth.uid()) and kind = 'person' and status = 'active' and guardian_member_id is null
              and (household_id, role) in (select i.household_id, i.role from private.my_open_invitations() i
                                            where i.member_id is null));

-- Reclamar el perfil sin conexión que nombra la invitación, con su rol y sin responsable.
grant update (user_id) on public.household_members to hogarly_api;
create policy members_api_claim on public.household_members for update to hogarly_api
  using (user_id is null and (household_id, id) in (select i.household_id, i.member_id from private.my_open_invitations() i))
  with check (user_id = (select auth.uid()) and guardian_member_id is null
              and (household_id, id, role) in (select i.household_id, i.member_id, i.role from private.my_open_invitations() i));

-- Las políticas de escritura se suman entre sí (una fila que deja ver una puede pasar el control de
-- otra): el usuario de un perfil lo pone solo quien lo reclama, tal como dice su invitación.
create function private.guard_member_user()
returns trigger language plpgsql set search_path = '' as $$
begin
  if current_user = 'hogarly_api' and not (
       old.user_id is null and new.user_id = auth.uid() and new.status = 'active' and new.guardian_member_id is null
       and exists (select 1 from private.my_open_invitations() i
                    where i.household_id = new.household_id and i.member_id = new.id and i.role = new.role)) then
    raise exception 'Un perfil lo reclama solo quien tiene la invitación' using errcode = 'insufficient_privilege';
  end if;
  return new;
end $$;
revoke all on function private.guard_member_user() from public, anon, authenticated;

create trigger members_claim_only
  before update of user_id on public.household_members
  for each row when (old.user_id is distinct from new.user_id)
  execute function private.guard_member_user();

-- Mi invitación: la bloqueo al aceptarla y, ya dentro de su hogar, la marco aceptada.
grant update (accepted_at) on public.household_invitations to hogarly_api;
create policy invitations_api_accept on public.household_invitations for update to hogarly_api
  using (email = (select private.my_email()) and accepted_at is null and revoked_at is null)
  with check (email = (select private.my_email()) and household_id = (select private.my_household_id()));

-- ---------------------------------------------------------------------------
-- Invitar: si administro, en mi hogar. Quién invita lo pone la base.
-- ---------------------------------------------------------------------------
alter table public.household_invitations alter column created_by_member_id set default private.my_member_id();
grant insert (household_id, email, member_id, role) on public.household_invitations to hogarly_api;
create policy invitations_api_create on public.household_invitations for insert to hogarly_api
  with check (household_id = (select private.my_household_id()) and (select private.is_admin())
              and created_by_member_id = (select private.my_member_id()));

-- ---------------------------------------------------------------------------
-- Salir siendo el único registrado: se borra el hogar con todo lo suyo.
-- ---------------------------------------------------------------------------
grant delete on public.households to hogarly_api;
create policy households_api_delete on public.households for delete to hogarly_api
  using (id = (select private.my_household_id())
         and not exists (select 1 from public.household_members m
                          where m.household_id = households.id and m.status = 'active'
                            and m.user_id is not null and m.user_id <> (select auth.uid())));

-- ---------------------------------------------------------------------------
-- Las funciones SQL reemplazadas y las ayudas que solo ellas usaban. private.deactivate_member
-- repetía leave() de api/ops/members.ts; check_guardian lo usaba solo ella; initial_weight,
-- solo accept_invitation.
-- ---------------------------------------------------------------------------
drop function public.create_invitation(text, public.member_role, uuid);
drop function public.revoke_invitation(uuid);
drop function public.accept_invitation(uuid);
drop function public.leave_household(text, uuid[], boolean);
drop function private.check_claimable(public.household_members);
drop function private.deactivate_member(uuid, uuid, boolean);
drop function private.check_guardian(uuid, boolean);
drop function private.initial_weight(uuid);
