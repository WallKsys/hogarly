-- Los cinco hogares del diseño (sección 6), solo para la base local: `db push` no incluye datos
-- de ejemplo. Se arman con las mismas funciones que usa la app.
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
  perform public.create_household('Pareja con tarjetas', 'ARS', 2::smallint, 'America/Argentina/Buenos_Aires', '{"kind":"day_of_month","day":25}',
    'open', 'equal', 'Persona 1', 1, '[]', array['Comida', 'Casa', 'Otros'], 'Efectivo');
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
  perform public.create_household('Pareja según ingresos', 'ARS', 2::smallint, 'America/Argentina/Buenos_Aires', '{"kind":"day_of_month","day":1}',
    'open', 'percentage', 'Persona 3', 100, '[]', array['Comida', 'Otros'], 'Efectivo');
  perform public.create_invitation('seed4@example.test', 'admin', null);
  perform set_config('request.jwt.claims', json_build_object('sub', u[4])::text, true);
  perform public.accept_invitation((select id from public.preview_invitation()));
  perform public.set_household_split('percentage', jsonb_build_array(
    jsonb_build_object('member_id', (select id from public.household_members where user_id = u[3]), 'weight', 65),
    jsonb_build_object('member_id', (select id from public.household_members where user_id = u[4]), 'weight', 35)));

  -- 3. Tres roommates, uno privado y varios pagadores: personas 5, 6 y 7.
  perform set_config('request.jwt.claims', json_build_object('sub', u[5])::text, true);
  perform public.create_household('Roommates', 'ARS', 2::smallint, 'America/Argentina/Buenos_Aires', '{"kind":"week_of_month","week":"1","weekday":1}',
    'open', 'equal', 'Persona 5', 1, '[]', array['Comida', 'Otros'], 'Efectivo');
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
  perform public.create_household('Familia', 'ARS', 2::smallint, 'America/Argentina/Buenos_Aires', '{"kind":"day_of_month","day":10}',
    'open', 'equal', 'Persona 8', 1, '[{"display_name":"Hijo","split_weight":0}]', array['Comida', 'Otros'], 'Efectivo');
  perform public.create_invitation('seed9@example.test', 'admin', null);
  perform set_config('request.jwt.claims', json_build_object('sub', u[9])::text, true);
  perform public.accept_invitation((select id from public.preview_invitation()));
  m := public.enable_fund('Cuenta conjunta', private.my_member_id());
  perform public.save_payment_method(null, 'Tarjeta conjunta', m, 'household_rule', null, true, cierre, vence, private.next_occurrence(cierre, hoy), 0::smallint);

  -- 5. Una persona, sin dividir nada: persona 10.
  perform set_config('request.jwt.claims', json_build_object('sub', u[10])::text, true);
  perform public.create_household('Una persona', 'ARS', 2::smallint, 'America/Argentina/Buenos_Aires', '{"kind":"day_of_month","day":1}',
    'private', 'equal', 'Persona 10', 1, '[]', array['Comida', 'Otros'], 'Efectivo');
  update public.households set settlement_enabled = false where id = private.my_household_id();
end $$;

-- Contraseña local del rol de la función `api` (Decisión 5). Solo local: el remoto tiene la suya.
alter role hogarly_api password 'solo-local';
