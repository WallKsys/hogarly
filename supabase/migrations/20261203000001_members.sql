-- Miembros, fondo común y reparto del hogar.

-- Miembro de mi hogar. Uno ajeno y uno inexistente dan el mismo error.
create function private.my_household_member(p_member uuid)
returns public.household_members language plpgsql stable security definer set search_path = '' as $$
declare
  found_row public.household_members;
begin
  select * into found_row from public.household_members m
   where m.id = p_member and m.household_id = private.my_household_id();
  if not found then
    raise exception 'El miembro no existe' using errcode = 'P0002';
  end if;
  return found_row;
end $$;

create function private.check_guardian(p_guardian uuid, p_must_be_admin boolean default false)
returns void language plpgsql stable security definer set search_path = '' as $$
declare
  g public.household_members := private.my_household_member(p_guardian);
begin
  if g.status <> 'active' or g.user_id is null or (p_must_be_admin and g.role <> 'admin') then
    raise exception 'El responsable tiene que ser un % activo',
      case when p_must_be_admin then 'administrador' else 'miembro registrado' end using errcode = '23514';
  end if;
end $$;

-- Con el hogar ya bloqueado por quien llama.
create function private.check_has_admin()
returns void language plpgsql stable security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.household_members m
                  where m.household_id = private.my_household_id() and m.status = 'active' and m.role = 'admin') then
    raise exception 'El hogar necesita al menos un administrador' using errcode = '23514';
  end if;
end $$;

create function public.add_unconnected_member(p_display_name text, p_guardian uuid)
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
  select hh, p_guardian, btrim(p_display_name), case h.split_basis when 'percentage' then 0 else 1 end
    from public.households h where h.id = hh
  returning id into new_id;
  return new_id;
end $$;

create function public.update_member(p_member uuid, p_display_name text, p_role public.member_role, p_guardian uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  m public.household_members;
begin
  perform private.require_admin();
  m := private.my_household_member(p_member);
  if m.status <> 'active' then
    raise exception 'El miembro ya no está en el hogar' using errcode = '23514';
  end if;
  if m.user_id is null then
    perform private.check_guardian(p_guardian);
  elsif p_guardian is not null then
    raise exception 'Un miembro registrado no tiene responsable' using errcode = '23514';
  end if;

  update public.household_members x
     set display_name = btrim(p_display_name), role = p_role, guardian_member_id = p_guardian
   where x.id = m.id;
  -- Se mira el hogar por el de quien llama: si se quitó el rol a sí mismo, sigue siendo miembro.
  perform private.check_has_admin();
end $$;

-- El reparto completo de una vez: de a un miembro, los porcentajes nunca suman 100.
create function public.set_household_split(p_basis public.split_basis, p_weights jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare
  hh    uuid;
  entry jsonb;
begin
  perform private.require_admin();
  hh := private.my_household_id();
  if jsonb_typeof(p_weights) is distinct from 'array' then
    raise exception 'El reparto debe ser una lista' using errcode = '22023';
  end if;
  for entry in select * from jsonb_array_elements(p_weights) loop
    perform private.my_household_member((entry ->> 'member_id')::uuid);
  end loop;
  if (select array_agg((e ->> 'member_id')::uuid order by (e ->> 'member_id')::uuid) from jsonb_array_elements(p_weights) e)
     is distinct from
     (select array_agg(m.id order by m.id) from public.household_members m
       where m.household_id = hh and m.kind = 'person' and m.status = 'active') then
    raise exception 'El reparto tiene que incluir una vez a cada miembro activo' using errcode = '22023';
  end if;

  update public.households h set split_basis = p_basis where h.id = hh;
  update public.household_members m
     set split_weight = (e ->> 'weight')::numeric
    from jsonb_array_elements(p_weights) e
   where m.id = (e ->> 'member_id')::uuid;
end $$;

-- Saca a un miembro, sin comprobar quién llama: lo hacen las funciones que la usan, con el
-- hogar bloqueado. Los saldos y las cuotas se controlan desde las fases 3 y 4.
create function private.deactivate_member(p_member uuid, p_guardian uuid, p_archive boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare
  hh uuid := private.my_household_id();
  m  public.household_members := private.my_household_member(p_member);
begin
  if m.status <> 'active' then
    raise exception 'El miembro ya no está en el hogar' using errcode = '23514';
  end if;
  perform private.check_guardian(p_guardian, true);
  if p_guardian = p_member then
    raise exception 'Nadie responde por sus propios pagos al salir' using errcode = '23514';
  end if;
  if exists (select 1 from public.household_members x where x.guardian_member_id = m.id and x.status = 'active') then
    raise exception 'Antes hay que reasignar a quienes tiene a cargo' using errcode = '23514';
  end if;
  if m.split_weight > 0 and (select h.split_basis from public.households h where h.id = hh) = 'percentage' then
    raise exception 'Antes hay que reasignar su parte del reparto' using errcode = '23514';
  end if;
  if not coalesce(p_archive, false) and (
       exists (select 1 from public.payment_methods p where p.payer_member_id = m.id and p.archived_at is null)
    or exists (select 1 from public.payment_cards c where c.holder_member_id = m.id and c.archived_at is null)) then
    raise exception 'Tiene medios o tarjetas activos' using errcode = '23514';
  end if;

  update public.payment_cards c set archived_at = now()
   where c.household_id = hh and c.archived_at is null
     and (c.holder_member_id = m.id
          or c.payment_method_id in (select p.id from public.payment_methods p where p.payer_member_id = m.id));
  update public.payment_methods p set archived_at = now()
   where p.payer_member_id = m.id and p.archived_at is null;

  -- Lo que queda activo no puede seguir asignándole gastos.
  update public.payment_methods p set default_split_mode = 'ask_always', assigned_member_id = null
   where p.assigned_member_id = m.id and p.archived_at is null;
  update public.payment_cards c set split_mode = 'ask_always', assigned_member_id = null
   where c.assigned_member_id = m.id and c.archived_at is null;
  update public.household_invitations i set revoked_at = now()
   where i.member_id = m.id and i.accepted_at is null and i.revoked_at is null;

  -- Los pagos de ex miembros a su cargo pasan al mismo responsable.
  update public.household_members x set guardian_member_id = p_guardian where x.guardian_member_id = m.id;
  update public.household_members x
     set status = 'inactive', left_at = now(), role = 'member', split_weight = 0, guardian_member_id = p_guardian
   where x.id = m.id;

  if not exists (select 1 from public.household_members x
                  where x.household_id = hh and x.status = 'active' and x.role = 'admin') then
    raise exception 'El hogar necesita al menos un administrador' using errcode = '23514';
  end if;
end $$;

-- Uno mismo puede salir y un administrador puede sacar a otro.
create function public.deactivate_member(p_member uuid, p_guardian uuid, p_archive boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_member();
  perform 1 from public.households h where h.id = private.my_household_id() for update;
  if p_member is distinct from private.require_member() then
    perform private.require_admin();
  end if;
  perform private.deactivate_member(p_member, p_guardian, p_archive);
end $$;

create function public.enable_fund(p_display_name text, p_guardian uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  hh   uuid;
  fund public.household_members;
begin
  perform private.require_admin();
  hh := private.my_household_id();
  perform private.check_guardian(p_guardian);
  select * into fund from public.household_members m where m.household_id = hh and m.kind = 'fund';
  if not found then
    insert into public.household_members (household_id, kind, display_name, guardian_member_id, split_weight)
    values (hh, 'fund', btrim(p_display_name), p_guardian, 0)
    returning * into fund;
  elsif fund.status = 'active' then
    raise exception 'El hogar ya tiene un fondo' using errcode = '23505';
  else
    update public.household_members m
       set status = 'active', left_at = null, display_name = btrim(p_display_name), guardian_member_id = p_guardian
     where m.id = fund.id;
  end if;
  return fund.id;
end $$;

revoke all on function
  private.my_household_member(uuid), private.check_guardian(uuid, boolean), private.check_has_admin(),
  private.deactivate_member(uuid, uuid, boolean),
  public.add_unconnected_member(text, uuid),
  public.update_member(uuid, text, public.member_role, uuid),
  public.set_household_split(public.split_basis, jsonb),
  public.deactivate_member(uuid, uuid, boolean),
  public.enable_fund(text, uuid)
from public, anon, authenticated;
grant execute on function
  public.add_unconnected_member(text, uuid),
  public.update_member(uuid, text, public.member_role, uuid),
  public.set_household_split(public.split_basis, jsonb),
  public.deactivate_member(uuid, uuid, boolean),
  public.enable_fund(text, uuid)
to authenticated;
