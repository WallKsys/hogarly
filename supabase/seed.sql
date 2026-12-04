-- Los cinco hogares del diseño (sección 6), solo para la base local: `db push` no incluye datos
-- de ejemplo. Todo pasó a `api`: se inserta directo, como postgres, con las mismas filas que
-- dejarían las operaciones.

-- Las reglas de fecha están solo en src/domain/dateRule.ts. Para fechar los datos de ejemplo
-- alcanza con esta copia mínima: el día de la regla en el mes de `d`, y el primero después de `d`.
create function pg_temp.rule_day(r jsonb, d date) returns date language sql immutable as $f$
  select case when r ->> 'kind' = 'day_of_month'
              then least(m + (r ->> 'day')::int - 1, (m + interval '1 month - 1 day')::date)
              else b + ((r ->> 'weekday')::int - extract(isodow from b)::int + 7) % 7 end
    from (select date_trunc('month', d)::date as m) x,
         lateral (select case when r ->> 'week' = 'last' then (m + interval '1 month - 7 days')::date
                              else m + ((r ->> 'week')::int - 1) * 7 end as b) y
$f$;
create function pg_temp.next_on(r jsonb, d date) returns date language sql immutable as $f$
  select case when pg_temp.rule_day(r, d) > d then pg_temp.rule_day(r, d)
              else pg_temp.rule_day(r, (date_trunc('month', d) + interval '1 month')::date) end
$f$;

-- Lo que hacen ensureCycleForDate y ensureCycleForSeq hacia adelante: el período que contiene `d`
-- (o el número `n`), creando los que falten. El primero va de la última fecha de la regla hasta la
-- víspera de la próxima; cada uno sigue al anterior y dura al menos 15 días.
create function pg_temp.cycle(hh uuid, d date default null, n int default null) returns uuid language plpgsql as $f$
declare
  r     jsonb := (select period_rule from public.households where id = hh);
  v_found uuid;
  prev  record;
  start date;
begin
  if d is null and n is null then raise exception 'pg_temp.cycle: falta la fecha o el número'; end if;
  loop
    select id into v_found from public.billing_cycles where household_id = hh and (d between starts_on and ends_on or seq = n);
    if v_found is not null then return v_found; end if;
    select seq, ends_on into prev from public.billing_cycles where household_id = hh order by seq desc limit 1;
    if prev is null then
      start := case when pg_temp.rule_day(r, d) <= d then pg_temp.rule_day(r, d)
                    else pg_temp.rule_day(r, (date_trunc('month', d) - interval '1 month')::date) end;
      insert into public.billing_cycles (household_id, seq, starts_on, ends_on)
      values (hh, 0, start, pg_temp.next_on(r, start) - 1);
    else
      insert into public.billing_cycles (household_id, seq, starts_on, ends_on)
      values (hh, prev.seq + 1, prev.ends_on + 1, pg_temp.next_on(r, prev.ends_on + 15) - 1);
    end if;
  end loop;
end $f$;

-- Lo que hace savePaymentMethod al crear: el medio y, con cierre, su primer resumen (cierra en la
-- próxima fecha de la regla) en el período del cierre corrido `off`.
create function pg_temp.add_method(hh uuid, p_name text, payer uuid, mode public.split_mode, cuotas boolean,
  closing jsonb, due jsonb, off int) returns uuid language plpgsql as $f$
declare
  v_id    uuid;
  closes  date;
  v_cycle uuid;
  v_seq   int;
begin
  insert into public.payment_methods (household_id, name, payer_member_id, default_split_mode, allows_installments, closing_rule, due_rule)
  values (hh, p_name, payer, mode, cuotas, closing, due) returning id into v_id;
  if closing is not null then
    closes := pg_temp.next_on(closing, current_date);
    -- En instrucciones separadas: una consulta no ve el período que crea una función que llama.
    v_cycle := pg_temp.cycle(hh, closes);
    select seq into v_seq from public.billing_cycles where id = v_cycle;
    insert into public.card_statements (household_id, payment_method_id, cycle_id, closes_on, due_on)
    values (hh, v_id, pg_temp.cycle(hh, n => v_seq + off), closes, pg_temp.next_on(due, closes));
  end if;
  return v_id;
end $f$;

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
  perform pg_temp.cycle(v_household, private.household_today(v_household));
  return v_household;
end $f$;

-- Lo que hacen createInvitation y acceptInvitation: la invitación de quien administra, ya
-- aceptada, y la fila de quien entra con el rol de la invitación, la visibilidad inicial del hogar,
-- su parte inicial (1 en partes iguales, 0 con porcentajes) y el nombre de su cuenta.
create function pg_temp.invite_and_join(p_inviter uuid, p_user uuid, p_role public.member_role)
returns void language plpgsql as $f$
declare
  v_inviter public.household_members;
  v_house   public.households;
begin
  select * into v_inviter from public.household_members where user_id = p_inviter and status = 'active';
  select * into v_house from public.households where id = v_inviter.household_id;
  insert into public.household_invitations (household_id, email, role, created_by_member_id, accepted_at)
  select v_house.id, u.email, p_role, v_inviter.id, now() from auth.users u where u.id = p_user;
  insert into public.household_members (household_id, user_id, display_name, role, visibility, split_weight)
  select v_house.id, p_user, u.raw_user_meta_data ->> 'full_name', p_role, v_house.default_visibility,
         case v_house.split_basis when 'percentage' then 0 else 1 end
    from auth.users u where u.id = p_user;
end $f$;

do $$
declare
  u uuid[] := array(select ('5eed0000-0000-0000-0000-0000000000' || lpad(i::text, 2, '0'))::uuid from generate_series(1, 10) i);
  i int;
  m uuid;
  k uuid;
  acting uuid;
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
  perform pg_temp.invite_and_join(u[1], u[2], 'member');
  k := private.my_member_id();
  m := pg_temp.add_method(private.my_household_id(), 'Cuenta de Persona 1', k, 'household_rule', true, cierre, vence, 0);
  -- Lo que hace saveCard: las tarjetas de la cuenta, con el reparto del medio.
  insert into public.payment_cards (household_id, payment_method_id, holder_member_id, label) values
    (private.my_household_id(), m, k, 'Titular'),
    (private.my_household_id(), m, (select id from public.household_members where user_id = u[2]), 'Adicional');
  perform pg_temp.add_method(private.my_household_id(), 'De quien la usa', k, 'assigned_to_member', true, cierre, vence, 1);

  -- 2. Pareja según ingresos 65/35: personas 3 y 4.
  perform set_config('request.jwt.claims', json_build_object('sub', u[3])::text, true);
  perform pg_temp.create_household(u[3], 'Pareja según ingresos', '{"kind":"day_of_month","day":1}',
    'open', 'percentage', 'Persona 3', 100, '[]', array['Comida', 'Otros']);
  perform pg_temp.invite_and_join(u[3], u[4], 'admin');
  -- Lo que hace setHouseholdSplit: el reparto completo de una vez.
  update public.household_members set split_weight = case user_id when u[3] then 65 else 35 end
   where user_id in (u[3], u[4]) and status = 'active';

  -- 3. Tres roommates, uno privado y varios pagadores: personas 5, 6 y 7.
  perform set_config('request.jwt.claims', json_build_object('sub', u[5])::text, true);
  perform pg_temp.create_household(u[5], 'Roommates', '{"kind":"week_of_month","week":"1","weekday":1}',
    'open', 'equal', 'Persona 5', 1, '[]', array['Comida', 'Otros']);
  perform pg_temp.invite_and_join(u[5], u[6], 'member');
  perform pg_temp.invite_and_join(u[5], u[7], 'member');
  update public.household_members set display_name = 'Persona 7', visibility = 'private', notifications_enabled = true
   where user_id = u[7] and status = 'active';
  perform set_config('request.jwt.claims', json_build_object('sub', u[5])::text, true);
  for i in 5 .. 7 loop
    acting := (select id from public.household_members where user_id = u[i]);
    perform pg_temp.add_method(private.my_household_id(), 'Débito de Persona ' || i, acting, 'household_rule', false, null, null, 0);
  end loop;

  -- 4. Familia con cuenta conjunta, fondo y un hijo sin conexión: personas 8 y 9.
  perform set_config('request.jwt.claims', json_build_object('sub', u[8])::text, true);
  perform pg_temp.create_household(u[8], 'Familia', '{"kind":"day_of_month","day":10}',
    'open', 'equal', 'Persona 8', 1, '[{"display_name":"Hijo","split_weight":0}]', array['Comida', 'Otros']);
  perform pg_temp.invite_and_join(u[8], u[9], 'admin');
  perform set_config('request.jwt.claims', json_build_object('sub', u[9])::text, true);
  -- Lo que hace enableFund: el fondo, sin parte, a cargo de quien lo activa.
  insert into public.household_members (household_id, kind, display_name, guardian_member_id, split_weight)
  values (private.my_household_id(), 'fund', 'Cuenta conjunta', private.my_member_id(), 0)
  returning id into m;
  perform pg_temp.add_method(private.my_household_id(), 'Tarjeta conjunta', m, 'household_rule', true, cierre, vence, 0);

  -- 5. Una persona, sin dividir nada: persona 10.
  perform set_config('request.jwt.claims', json_build_object('sub', u[10])::text, true);
  perform pg_temp.create_household(u[10], 'Una persona', '{"kind":"day_of_month","day":1}',
    'private', 'equal', 'Persona 10', 1, '[]', array['Comida', 'Otros']);
  update public.households set settlement_enabled = false where id = private.my_household_id();
end $$;

-- Contraseña local del rol de la función `api` (Decisión 5). Solo local: el remoto tiene la suya.
alter role hogarly_api password 'solo-local';
