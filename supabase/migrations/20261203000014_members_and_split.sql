-- Miembros, fondo común, reparto y salidas pasan a `api` (addUnconnectedMember, updateMember,
-- setHouseholdSplit, deactivateMember, enableFund). Los roles y permisos viven en TypeScript; la
-- base guarda los invariantes, el límite del hogar y la privacidad de cada miembro.
-- private.deactivate_member, check_guardian, initial_weight, require_admin, require_member y
-- my_household_member quedan mientras los usen las funciones de invitaciones y medios (tareas 5 y 6).

-- ---------------------------------------------------------------------------
-- Al menos un administrador activo, al confirmar: vale aunque una operación no lo controle.
-- Bloquea el hogar antes de mirar: dos transacciones que quitan cada una a un administrador
-- distinto se ordenan, y la segunda (con una lectura nueva, en READ COMMITTED) ve lo que confirmó
-- la primera. Quien cambie miembros tiene que bloquear el hogar antes, como las operaciones y las
-- funciones SQL; si no, dos escrituras cruzadas pueden trabarse y la base aborta una.
-- Un hogar que se borra entero no tiene a quién controlar.
-- ---------------------------------------------------------------------------
create function private.check_household_admin()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  hh uuid := case when tg_op = 'DELETE' then old.household_id else new.household_id end;
begin
  perform 1 from public.households h where h.id = hh for update;
  if not found then
    return null;
  end if;
  if not exists (select 1 from public.household_members m
                  where m.household_id = hh and m.status = 'active' and m.role = 'admin') then
    raise exception 'El hogar necesita al menos un administrador activo' using errcode = 'check_violation';
  end if;
  return null;
end $$;

create constraint trigger members_have_admin
  after insert or delete or update of role, status on public.household_members
  deferrable initially deferred for each row execute function private.check_household_admin();

-- ---------------------------------------------------------------------------
-- Versión del reparto (ediciones a la vez): sube cuando cambia la forma de repartir o una parte,
-- y no con el resto del hogar. La escribe solo la base.
-- ---------------------------------------------------------------------------
alter table public.households add column split_version integer not null default 1;

create function private.bump_split_version_on_basis()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.split_basis is distinct from old.split_basis then
    new.split_version := old.split_version + 1;
  end if;
  return new;
end $$;

create trigger households_split_version
  before update of split_basis on public.households
  for each row execute function private.bump_split_version_on_basis();

create function private.bump_split_version()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update public.households h set split_version = h.split_version + 1 where h.id = new.household_id;
  return null;
end $$;

create trigger members_split_version
  after update of split_weight on public.household_members
  for each row when (old.split_weight is distinct from new.split_weight)
  execute function private.bump_split_version();

revoke all on function private.check_household_admin(), private.bump_split_version_on_basis(),
  private.bump_split_version() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- La privacidad y los avisos de un miembro los cambia solo él, aunque la función pueda cambiar
-- otras columnas de cualquier miembro de su hogar.
-- ---------------------------------------------------------------------------
create function private.guard_member_privacy()
returns trigger language plpgsql set search_path = '' as $$
begin
  if current_user = 'hogarly_api' and new.user_id is distinct from auth.uid() then
    raise exception 'La privacidad y los avisos los cambia cada uno' using errcode = 'insufficient_privilege';
  end if;
  return new;
end $$;
revoke all on function private.guard_member_privacy() from public, anon, authenticated;

create trigger members_own_privacy
  before update of visibility, notifications_enabled on public.household_members
  for each row when (old.visibility is distinct from new.visibility
                     or old.notifications_enabled is distinct from new.notifications_enabled)
  execute function private.guard_member_privacy();

-- ---------------------------------------------------------------------------
-- Lo que escribe `api`: miembros y fondo de su hogar, y lo que archiva o anula una salida.
-- ---------------------------------------------------------------------------
grant insert (kind) on public.household_members to hogarly_api;
grant update (role, guardian_member_id, status, left_at, split_weight) on public.household_members to hogarly_api;
create policy members_api_insert_fund on public.household_members for insert to hogarly_api
  with check (household_id = (select private.my_household_id()) and kind = 'fund' and user_id is null);
create policy members_api_update on public.household_members for update to hogarly_api
  using (household_id = (select private.my_household_id()))
  with check (household_id = (select private.my_household_id()));

grant update (archived_at, default_split_mode, assigned_member_id) on public.payment_methods to hogarly_api;
create policy methods_api_update on public.payment_methods for update to hogarly_api
  using (household_id = (select private.my_household_id()))
  with check (household_id = (select private.my_household_id()));

grant update (archived_at, split_mode, assigned_member_id) on public.payment_cards to hogarly_api;
create policy cards_api_update on public.payment_cards for update to hogarly_api
  using (household_id = (select private.my_household_id()))
  with check (household_id = (select private.my_household_id()));

-- La app de un miembro común no ve las invitaciones; la función sí, para anularlas al salir.
grant update (revoked_at) on public.household_invitations to hogarly_api;
create policy invitations_api_read on public.household_invitations for select to hogarly_api
  using (household_id = (select private.my_household_id()));
create policy invitations_api_revoke on public.household_invitations for update to hogarly_api
  using (household_id = (select private.my_household_id()))
  with check (household_id = (select private.my_household_id()));

-- ---------------------------------------------------------------------------
-- Las funciones SQL reemplazadas, y la ayuda que solo usaba update_member.
-- ---------------------------------------------------------------------------
drop function public.add_unconnected_member(text, uuid);
drop function public.update_member(uuid, text, public.member_role, uuid);
drop function public.set_household_split(public.split_basis, jsonb);
drop function public.deactivate_member(uuid, uuid, boolean);
drop function public.enable_fund(text, uuid);
drop function private.check_has_admin();
