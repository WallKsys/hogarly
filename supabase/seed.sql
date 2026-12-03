-- Los cinco hogares del diseño (sección 6), solo para la base local: `db push` no incluye datos
-- de ejemplo. Se arman con las funciones SQL que todavía usa la app; lo que ya pasó a `api` se
-- inserta directo, como postgres, con las mismas filas que dejaría la operación.

-- Lo que hace createHousehold: el hogar, quien lo crea como administrador, los sin conexión a su
-- cargo, las categorías, el efectivo y el período de hoy del hogar.
create function pg_temp.create_household(
  p_user uuid, p_name text, p_period_rule jsonb, p_default_visibility public.visibility,
  p_split_basis public.split_basis, p_display_name text, p_my_weight numeric, p_unconnected jsonb,
  p_categories text[]
) returns uuid language plpgsql as $f$
declare
  v_household uuid := gen_random_uuid();
  v_me        uuid := gen_random_uuid();
begin
  insert into public.households (id, name, currency_code, currency_exponent, time_zone, period_rule,
                                 default_visibility, split_basis)
  values (v_household, p_name, 'ARS', 2, 'America/Argentina/Buenos_Aires', p_period_rule,
          p_default_visibility, p_split_basis);
  insert into public.household_members (id, household_id, user_id, display_name, role, visibility, split_weight)
  values (v_me, v_household, p_user, p_display_name, 'admin', p_default_visibility, p_my_weight);
  insert into public.household_members (household_id, guardian_member_id, display_name, split_weight)
  select v_household, v_me, m ->> 'display_name', (m ->> 'split_weight')::numeric
    from jsonb_array_elements(p_unconnected) m;
  insert into public.categories (household_id, name) select v_household, c from unnest(p_categories) c;
  insert into public.payment_methods (household_id, name, default_split_mode)
  values (v_household, 'Efectivo', 'ask_always');
  perform private.ensure_cycle_for_date(v_household, private.household_today(v_household));
  return v_household;
end $f$;

do $$
declare
  u uuid[] := array(select ('5eed0000-0000-0000-0000-0000000000' || lpad(i::text, 2, '0'))::uuid from generate_series(1, 10) i);
  i int;
  m uuid;
  k uuid;
  acting uuid;
  hoy date := current_date;
  cierre jsonb := '{"kind":"week_of_month","week":"3","weekday":4}';
  vence  jsonb := '{"kind":"week_of_month","week":"1","weekday":3}';
begin
  for i in 1 .. 10 loop
    insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data)
    values (u[i], 'seed' || i || '@example.test', now(), jsonb_build_object('full_name', 'Persona ' || i));
    insert into auth.identities (provider_id, user_id, provider, identity_data)
    values ('seed' || i, u[i], 'google', jsonb_build_object('sub', 'seed' || i, 'email', 'seed' || i || '@example.test', 'email_verified', true));
  end loop;

  -- 1. Pareja con tarjetas y adicionales: personas 1 y 2.
  perform set_config('request.jwt.claims', json_build_object('sub', u[1])::text, true);
  perform pg_temp.create_household(u[1], 'Pareja con tarjetas', '{"kind":"day_of_month","day":25}',
    'open', 'equal', 'Persona 1', 1, '[]', array['Comida', 'Casa', 'Otros']);
  perform public.create_invitation('seed2@example.test', 'member', null);
  perform set_config('request.jwt.claims', json_build_object('sub', u[2])::text, true);
  perform public.accept_invitation((select id from public.preview_invitation()));
  perform set_config('request.jwt.claims', json_build_object('sub', u[1])::text, true);
  k := private.my_member_id();
  m := public.save_payment_method(null, 'Cuenta de Persona 1', k, 'household_rule', null, true, cierre, vence, private.next_occurrence(cierre, hoy), 0::smallint);
  perform public.save_card(null, m, k, 'Titular', null, null);
  perform public.save_card(null, m, (select id from public.household_members where user_id = u[2]), 'Adicional', null, null);
  perform public.save_payment_method(null, 'De quien la usa', k, 'assigned_to_member', null, true, cierre, vence, private.next_occurrence(cierre, hoy), 1::smallint);

  -- 2. Pareja según ingresos 65/35: personas 3 y 4.
  perform set_config('request.jwt.claims', json_build_object('sub', u[3])::text, true);
  perform pg_temp.create_household(u[3], 'Pareja según ingresos', '{"kind":"day_of_month","day":1}',
    'open', 'percentage', 'Persona 3', 100, '[]', array['Comida', 'Otros']);
  perform public.create_invitation('seed4@example.test', 'admin', null);
  perform set_config('request.jwt.claims', json_build_object('sub', u[4])::text, true);
  perform public.accept_invitation((select id from public.preview_invitation()));
  -- Lo que hace setHouseholdSplit: el reparto completo de una vez.
  update public.household_members set split_weight = case user_id when u[3] then 65 else 35 end
   where user_id in (u[3], u[4]) and status = 'active';

  -- 3. Tres roommates, uno privado y varios pagadores: personas 5, 6 y 7.
  perform set_config('request.jwt.claims', json_build_object('sub', u[5])::text, true);
  perform pg_temp.create_household(u[5], 'Roommates', '{"kind":"week_of_month","week":"1","weekday":1}',
    'open', 'equal', 'Persona 5', 1, '[]', array['Comida', 'Otros']);
  perform public.create_invitation('seed6@example.test', 'member', null);
  perform public.create_invitation('seed7@example.test', 'member', null);
  for i in 6 .. 7 loop
    perform set_config('request.jwt.claims', json_build_object('sub', u[i])::text, true);
    perform public.accept_invitation((select id from public.preview_invitation()));
  end loop;
  update public.household_members set display_name = 'Persona 7', visibility = 'private', notifications_enabled = true
   where user_id = u[7] and status = 'active';
  perform set_config('request.jwt.claims', json_build_object('sub', u[5])::text, true);
  for i in 5 .. 7 loop
    acting := (select id from public.household_members where user_id = u[i]);
    perform public.save_payment_method(null, 'Débito de Persona ' || i, acting, 'household_rule', null, false, null, null, null, null);
  end loop;

  -- 4. Familia con cuenta conjunta, fondo y un hijo sin conexión: personas 8 y 9.
  perform set_config('request.jwt.claims', json_build_object('sub', u[8])::text, true);
  perform pg_temp.create_household(u[8], 'Familia', '{"kind":"day_of_month","day":10}',
    'open', 'equal', 'Persona 8', 1, '[{"display_name":"Hijo","split_weight":0}]', array['Comida', 'Otros']);
  perform public.create_invitation('seed9@example.test', 'admin', null);
  perform set_config('request.jwt.claims', json_build_object('sub', u[9])::text, true);
  perform public.accept_invitation((select id from public.preview_invitation()));
  -- Lo que hace enableFund: el fondo, sin parte, a cargo de quien lo activa.
  insert into public.household_members (household_id, kind, display_name, guardian_member_id, split_weight)
  values (private.my_household_id(), 'fund', 'Cuenta conjunta', private.my_member_id(), 0)
  returning id into m;
  perform public.save_payment_method(null, 'Tarjeta conjunta', m, 'household_rule', null, true, cierre, vence, private.next_occurrence(cierre, hoy), 0::smallint);

  -- 5. Una persona, sin dividir nada: persona 10.
  perform set_config('request.jwt.claims', json_build_object('sub', u[10])::text, true);
  perform pg_temp.create_household(u[10], 'Una persona', '{"kind":"day_of_month","day":1}',
    'private', 'equal', 'Persona 10', 1, '[]', array['Comida', 'Otros']);
  update public.households set settlement_enabled = false where id = private.my_household_id();
end $$;

-- Contraseña local del rol de la función `api` (Decisión 5). Solo local: el remoto tiene la suya.
alter role hogarly_api password 'solo-local';
