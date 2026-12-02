-- Base común de la configuración y perfil propio.

-- Mi miembro. Sin sesión o sin hogar, se rechaza.
create function private.require_member()
returns uuid language plpgsql stable security definer set search_path = '' as $$
declare
  me uuid := private.my_member_id();
begin
  if me is null then
    raise exception 'Hace falta iniciar sesión y tener un hogar' using errcode = '28000';
  end if;
  return me;
end $$;

-- Mi miembro, si soy administrador. Bloquea el hogar antes de mirar el rol: dos
-- administradores que se quitan el rol a la vez se ordenan, y el segundo ya no lo es.
create function private.require_admin()
returns uuid language plpgsql volatile security definer set search_path = '' as $$
declare
  me uuid := private.require_member();
begin
  perform 1 from public.households h where h.id = private.my_household_id() for update;
  if not private.is_admin() then
    raise exception 'Solo un administrador puede hacerlo' using errcode = '42501';
  end if;
  return me;
end $$;

create function public.set_my_profile(p_display_name text, p_visibility public.visibility, p_notifications boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.require_member();
begin
  update public.household_members m
     set display_name = btrim(p_display_name), visibility = p_visibility, notifications_enabled = p_notifications
   where m.id = me;
end $$;

revoke all on function private.require_member(), private.require_admin(),
  public.set_my_profile(text, public.visibility, boolean) from public, anon, authenticated;
grant execute on function public.set_my_profile(text, public.visibility, boolean) to authenticated;
