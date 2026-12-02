-- Con qué parte del reparto entra quien se suma: un solo lugar para las dos formas de sumarse.
-- Con porcentajes, 0 hasta que se reparte; en partes iguales, participa.
create function private.initial_weight(p_household uuid)
returns numeric language sql stable security definer set search_path = '' as $$
  select case h.split_basis when 'percentage' then 0 else 1 end from public.households h where h.id = p_household;
$$;
revoke all on function private.initial_weight(uuid) from public, anon, authenticated;

create or replace function public.add_unconnected_member(p_display_name text, p_guardian uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  hh     uuid;
  new_id uuid;
begin
  perform private.require_admin();
  hh := private.my_household_id();
  perform private.check_guardian(p_guardian);
  -- Un reintento después de una respuesta perdida no agrega a la misma persona dos veces.
  if exists (select 1 from public.household_members m
              where m.household_id = hh and m.status = 'active' and m.kind = 'person' and m.user_id is null
                and lower(m.display_name) = lower(btrim(p_display_name))) then
    raise exception 'Ya hay alguien con ese nombre' using errcode = '23505';
  end if;
  insert into public.household_members (household_id, guardian_member_id, display_name, split_weight)
  values (hh, p_guardian, btrim(p_display_name), private.initial_weight(hh))
  returning id into new_id;
  return new_id;
end $$;

create or replace function public.accept_invitation(p_invitation uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_user   uuid := auth.uid();
  my_email text := private.my_email();
  hh       public.households;
  inv      public.household_invitations;
  v_name   text;
begin
  if private.my_member_id() is not null then
    raise exception 'Ya tenés un hogar' using errcode = '23505';
  end if;
  -- Primero el hogar y después la invitación, en el mismo orden que las demás funciones.
  select h.* into hh from public.households h
   where h.id = (select i.household_id from public.household_invitations i where i.id = p_invitation and i.email = my_email)
     for update;
  select i.* into inv from public.household_invitations i
   where i.id = p_invitation and i.email = my_email
     and i.accepted_at is null and i.revoked_at is null and i.expires_at > now()
     for update;
  if hh.id is null or inv.id is null then
    raise exception 'La invitación no existe' using errcode = 'P0002';
  end if;

  if inv.member_id is not null then
    perform private.check_claimable(m) from public.household_members m where m.id = inv.member_id;
    update public.household_members m
       set user_id = v_user, guardian_member_id = null, role = inv.role, visibility = hh.default_visibility
     where m.id = inv.member_id;
  else
    select coalesce(nullif(btrim(left(btrim(u.raw_user_meta_data ->> 'full_name'), 40)), ''), left(split_part(my_email, '@', 1), 40))
      into v_name from auth.users u where u.id = v_user;
    insert into public.household_members (household_id, user_id, display_name, role, visibility, split_weight)
    values (hh.id, v_user, v_name, inv.role, hh.default_visibility, private.initial_weight(hh.id));
  end if;
  update public.household_invitations i set accepted_at = now() where i.id = inv.id;
  return hh.id;
end $$;
