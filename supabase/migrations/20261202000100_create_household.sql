-- Crea el hogar, sus miembros, categorías, efectivo y primer período, todo o nada.
-- Quien llama queda como administrador; el usuario sale de la sesión, nunca de un parámetro.
create function public.create_household(
  p_name text, p_currency_code text, p_currency_exponent smallint, p_time_zone text,
  p_period_rule jsonb, p_default_visibility public.visibility, p_split_basis public.split_basis,
  p_display_name text, p_my_weight numeric,
  p_unconnected jsonb,
  p_categories text[], p_cash_name text
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_user      uuid := (select auth.uid());
  v_household uuid;
  v_me        uuid;
begin
  if v_user is null then
    raise exception 'Hace falta iniciar sesión' using errcode = '28000';
  end if;
  if not exists (select 1 from pg_catalog.pg_timezone_names z where z.name = p_time_zone) then
    raise exception 'La zona horaria no existe' using errcode = '22023';
  end if;
  if jsonb_typeof(p_unconnected) is distinct from 'array' then
    raise exception 'Los miembros sin conexión deben ser una lista' using errcode = '22023';
  end if;

  insert into public.households (name, currency_code, currency_exponent, time_zone, period_rule,
                                 default_visibility, split_basis)
  values (p_name, p_currency_code, p_currency_exponent, p_time_zone, p_period_rule,
          p_default_visibility, p_split_basis)
  returning id into v_household;

  -- Un usuario que ya está en un hogar choca con household_members_one_household_per_user (23505).
  insert into public.household_members (household_id, user_id, display_name, role, visibility, split_weight)
  values (v_household, v_user, p_display_name, 'admin', p_default_visibility, p_my_weight)
  returning id into v_me;

  insert into public.household_members (household_id, guardian_member_id, display_name, split_weight)
  select v_household, v_me, m ->> 'display_name', (m ->> 'split_weight')::numeric
    from jsonb_array_elements(p_unconnected) m;

  insert into public.categories (household_id, name)
  select v_household, c from unnest(p_categories) c;

  insert into public.payment_methods (household_id, name, default_split_mode)
  values (v_household, p_cash_name, 'ask_always');

  perform private.ensure_cycle_for_date(v_household, private.household_today(v_household));
  return v_household;
end $$;

revoke all on function public.create_household(text, text, smallint, text, jsonb, public.visibility,
  public.split_basis, text, numeric, jsonb, text[], text) from public, anon;
grant execute on function public.create_household(text, text, smallint, text, jsonb, public.visibility,
  public.split_basis, text, numeric, jsonb, text[], text) to authenticated;
