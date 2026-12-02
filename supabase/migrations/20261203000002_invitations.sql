-- Invitaciones sin enlace y salida del hogar.

-- Email verificado por Google. No el de auth.users: ese se podría cambiar según cómo esté
-- configurado el ingreso, y abriría una invitación ajena.
create function private.google_email(p_user uuid)
returns text language sql stable security definer set search_path = '' as $$
  select lower(btrim(i.identity_data ->> 'email'))
    from auth.identities i
   where i.user_id = p_user and i.provider = 'google' and (i.identity_data ->> 'email_verified')::boolean
   order by i.last_sign_in_at desc nulls last limit 1;
$$;

-- Mi email. Sale de la cuenta, nunca de un parámetro.
create function private.my_email()
returns text language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null then
    raise exception 'Hace falta iniciar sesión' using errcode = '28000';
  end if;
  return private.google_email(auth.uid());
end $$;

create function private.check_claimable(m public.household_members)
returns void language plpgsql immutable set search_path = '' as $$
begin
  if m.status <> 'active' or m.kind <> 'person' or m.user_id is not null then
    raise exception 'Solo se reclama un perfil activo y sin conexión' using errcode = '23514';
  end if;
end $$;

create function public.create_invitation(p_email text, p_role public.member_role, p_member uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  me      uuid;
  hh      uuid;
  v_email text := lower(btrim(p_email));
  new_id  uuid;
begin
  me := private.require_admin();
  hh := private.my_household_id();
  if p_member is not null then
    perform private.check_claimable(private.my_household_member(p_member));
  end if;
  if exists (select 1 from public.household_members m
              where m.household_id = hh and m.status = 'active' and private.google_email(m.user_id) = v_email) then
    raise exception 'Esa persona ya está en el hogar' using errcode = '23505';
  end if;
  update public.household_invitations i set revoked_at = now()
   where i.household_id = hh and i.email = v_email
     and i.accepted_at is null and i.revoked_at is null and i.expires_at <= now();
  -- Un perfil lo reclama una sola persona: la invitación nueva reemplaza a la de otro email.
  update public.household_invitations i set revoked_at = now()
   where i.household_id = hh and i.member_id = p_member and i.email <> v_email
     and i.accepted_at is null and i.revoked_at is null;
  insert into public.household_invitations (household_id, email, member_id, role, created_by_member_id)
  values (hh, v_email, p_member, p_role, me)
  returning id into new_id;
  return new_id;
end $$;

create function public.revoke_invitation(p_invitation uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_admin();
  update public.household_invitations i set revoked_at = now()
   where i.id = p_invitation and i.household_id = private.my_household_id()
     and i.accepted_at is null and i.revoked_at is null;
  if not found then
    raise exception 'La invitación no existe' using errcode = 'P0002';
  end if;
end $$;

create function public.preview_invitation()
returns table (id uuid, household_name text, invited_by text)
language plpgsql stable security definer set search_path = '' as $$
declare
  my_email text := private.my_email();
begin
  return query
  select i.id, h.name, m.display_name
    from public.household_invitations i
    join public.households h on h.id = i.household_id
    join public.household_members m on m.id = i.created_by_member_id
   where i.email = my_email and i.accepted_at is null and i.revoked_at is null and i.expires_at > now()
   order by i.created_at desc;
end $$;

-- Una invitación ajena, vencida, anulada o usada da el mismo error que una inexistente.
create function public.accept_invitation(p_invitation uuid)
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
    values (hh.id, v_user, v_name, inv.role, hh.default_visibility, case hh.split_basis when 'percentage' then 0 else 1 end);
  end if;
  update public.household_invitations i set accepted_at = now() where i.id = inv.id;
  return hh.id;
end $$;

-- Salir del propio hogar. El único registrado lo borra entero y confirma con el nombre.
create function public.leave_household(p_confirm_name text, p_successors uuid[], p_archive boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare
  me        uuid;
  hh        public.households;
  successor uuid;
  m         public.household_members;
  guardian  uuid;
begin
  perform private.require_member();
  select h.* into hh from public.households h where h.id = private.my_household_id() for update;
  me := private.require_member();

  if not exists (select 1 from public.household_members x
                  where x.household_id = hh.id and x.status = 'active' and x.user_id is not null and x.id <> me) then
    if btrim(p_confirm_name) is distinct from btrim(hh.name) then
      raise exception 'El nombre no coincide' using errcode = '22023';
    end if;
    delete from public.households h where h.id = hh.id;
    return;
  end if;

  if coalesce(cardinality(p_successors), 0) > 0 then
    perform private.require_admin();
    foreach successor in array p_successors loop
      m := private.my_household_member(successor);
      if m.status <> 'active' or m.user_id is null or m.id = me then
        raise exception 'El nuevo administrador tiene que ser otro miembro registrado' using errcode = '23514';
      end if;
      update public.household_members x set role = 'admin' where x.id = m.id;
    end loop;
  end if;

  select x.id into guardian from public.household_members x
   where x.household_id = hh.id and x.status = 'active' and x.role = 'admin' and x.id <> me
   order by x.created_at, x.id limit 1;
  if guardian is null then
    raise exception 'Antes de salir hay que elegir otro administrador' using errcode = '23514';
  end if;
  perform private.deactivate_member(me, guardian, p_archive);
end $$;

revoke all on function
  private.google_email(uuid), private.my_email(), private.check_claimable(public.household_members),
  public.create_invitation(text, public.member_role, uuid), public.revoke_invitation(uuid),
  public.preview_invitation(), public.accept_invitation(uuid), public.leave_household(text, uuid[], boolean)
from public, anon, authenticated;
grant execute on function
  public.create_invitation(text, public.member_role, uuid), public.revoke_invitation(uuid),
  public.preview_invitation(), public.accept_invitation(uuid), public.leave_household(text, uuid[], boolean)
to authenticated;
