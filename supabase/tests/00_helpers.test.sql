-- Ayudas para las demás pruebas. Quedan en la base local hasta el próximo reset.
create extension if not exists pgtap with schema extensions;
drop schema if exists tests cascade;
create schema tests;
grant usage on schema tests to anon, authenticated;

create function tests.as_user(p_user uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
end $$;

create function tests.as_anon() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  perform set_config('role', 'anon', true);
end $$;

-- Como la función `api`: el rol hogarly_api con la identidad de un usuario (o ninguna).
create function tests.as_api(p_user uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims',
    case when p_user is null then '' else json_build_object('sub', p_user, 'role', 'authenticated')::text end, true);
  perform set_config('role', 'hogarly_api', true);
end $$;

create function tests.as_owner() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', '', true);
  perform set_config('role', 'postgres', true);
end $$;

-- Cuenta de Google de un usuario, con el email que tiene en auth.users.
create function tests.google(p_user uuid, p_verified boolean default true) returns void language sql as $$
  insert into auth.identities (provider_id, user_id, provider, identity_data)
  select 'google-' || u.id, u.id, 'google', jsonb_build_object('sub', 'google-' || u.id, 'email', u.email, 'email_verified', p_verified)
    from auth.users u where u.id = p_user
  on conflict (provider_id, provider) do update set identity_data = excluded.identity_data;
$$;

-- Ejecuta y fuerza los controles diferidos, que si no correrían recién en el commit.
create function tests.run(q text) returns void language plpgsql as $$
begin
  execute q;
  set constraints all immediate;
  set constraints all deferred;
end $$;

-- Hogar 1: Ana (admin, abierta), Beto (privado), Caro, Abuela sin conexión y fondo,
-- ambos a cargo de Ana. Hogar 2: Zoe.
create function tests.seed_home() returns void language plpgsql as $$
begin
  insert into auth.users (id, email) values
    ('00000000-0000-0000-0000-0000000000a1', 'ana@example.test'),
    ('00000000-0000-0000-0000-0000000000b1', 'beto@example.test'),
    ('00000000-0000-0000-0000-0000000000c1', 'caro@example.test'),
    ('00000000-0000-0000-0000-0000000000f1', 'zoe@example.test');
  insert into public.households (id, name, currency_code, currency_exponent, time_zone, period_rule) values
    ('10000000-0000-0000-0000-000000000000', 'Casa', 'ARS', 2, 'America/Argentina/Buenos_Aires', '{"kind":"day_of_month","day":25}'),
    ('20000000-0000-0000-0000-000000000000', 'Otra', 'ARS', 2, 'America/Argentina/Buenos_Aires', '{"kind":"day_of_month","day":1}');
  insert into public.household_members (id, household_id, user_id, display_name, role, visibility) values
    ('1a000000-0000-0000-0000-000000000000', '10000000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-0000000000a1', 'Ana', 'admin', 'open'),
    ('1b000000-0000-0000-0000-000000000000', '10000000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-0000000000b1', 'Beto', 'member', 'private'),
    ('1c000000-0000-0000-0000-000000000000', '10000000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-0000000000c1', 'Caro', 'member', 'open'),
    ('2f000000-0000-0000-0000-000000000000', '20000000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-0000000000f1', 'Zoe', 'admin', 'open');
  insert into public.household_members (id, household_id, kind, display_name, guardian_member_id, split_weight) values
    ('1d000000-0000-0000-0000-000000000000', '10000000-0000-0000-0000-000000000000', 'person', 'Abuela', '1a000000-0000-0000-0000-000000000000', 0),
    ('1e000000-0000-0000-0000-000000000000', '10000000-0000-0000-0000-000000000000', 'fund', 'Fondo', '1a000000-0000-0000-0000-000000000000', 0);
  insert into public.billing_cycles (id, household_id, seq, starts_on, ends_on) values
    ('c0000000-0000-0000-0000-000000000000', '10000000-0000-0000-0000-000000000000', 0, current_date - 20, current_date + 9),
    ('c1000000-0000-0000-0000-000000000000', '10000000-0000-0000-0000-000000000000', 1, current_date + 10, current_date + 40);
  insert into public.categories (id, household_id, name) values
    ('ca000000-0000-0000-0000-000000000000', '10000000-0000-0000-0000-000000000000', 'Comida'),
    ('cb000000-0000-0000-0000-000000000000', '20000000-0000-0000-0000-000000000000', 'Ajena');
  insert into public.payment_methods (id, household_id, name) values
    ('da000000-0000-0000-0000-000000000000', '10000000-0000-0000-0000-000000000000', 'Visa');
end $$;

-- Lo que deja createHousehold de `api`, para las pruebas que arman hogares en SQL como quien llama:
-- el hogar, quien llama como administrador, los sin conexión a su cargo, categorías, efectivo y
-- el período de hoy del hogar. Corre como postgres; el usuario sale de la sesión.
create function tests.create_household(p_name text, p_rule jsonb, p_vis public.visibility, p_basis public.split_basis,
  p_display_name text, p_my_weight numeric, p_unconnected jsonb, p_categories text[])
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_household uuid := gen_random_uuid();
  v_me        uuid := gen_random_uuid();
  v_day       int := (p_rule ->> 'day')::int;
  v_start     date;
begin
  -- Las reglas de fecha están solo en TypeScript: estas pruebas usan el día del mes, hasta el 28.
  if p_rule ->> 'kind' <> 'day_of_month' or v_day > 28 then
    raise exception 'tests.create_household: solo reglas de día del mes, hasta el 28';
  end if;
  insert into public.households (id, name, currency_code, currency_exponent, time_zone, period_rule, default_visibility, split_basis)
  values (v_household, p_name, 'ARS', 2, 'America/Argentina/Buenos_Aires', p_rule, p_vis, p_basis);
  insert into public.household_members (id, household_id, user_id, display_name, role, visibility, split_weight)
  values (v_me, v_household, auth.uid(), p_display_name, 'admin', p_vis, p_my_weight);
  insert into public.household_members (household_id, guardian_member_id, display_name, split_weight)
  select v_household, v_me, m ->> 'display_name', (m ->> 'split_weight')::numeric from jsonb_array_elements(p_unconnected) m;
  insert into public.categories (household_id, name) select v_household, c from unnest(p_categories) c;
  insert into public.payment_methods (household_id, name, default_split_mode) values (v_household, 'Efectivo', 'ask_always');
  -- El período de hoy: desde el último día de la regla hasta la víspera del próximo.
  v_start := date_trunc('month', private.household_today(v_household) - (v_day - 1))::date + (v_day - 1);
  insert into public.billing_cycles (household_id, seq, starts_on, ends_on)
  values (v_household, 0, v_start, (v_start + interval '1 month')::date - 1);
  return v_household;
end $$;

-- Un gasto del hogar 1. Los miembros se nombran por su prefijo: 1a, 1b, 1c, 1d, 1e.
create function tests.tx(payer text, amt bigint, sc text, vis text, shares jsonb,
                         cyc text default 'c0', creator text default '1a', cat text default 'ca')
returns uuid language plpgsql as $$
declare
  p uuid := gen_random_uuid();
  t uuid;
  k text;
  v text;
  z constant text := '000000-0000-0000-0000-000000000000';
  hh constant uuid := '10000000-0000-0000-0000-000000000000';
begin
  insert into public.purchases (id, household_id, payment_method_id, purchased_on, created_by_member_id)
  values (p, hh, ('da' || z)::uuid, current_date, (creator || z)::uuid);
  insert into public.transactions (household_id, purchase_id, cycle_id, category_id, payment_method_id,
    paid_by_member_id, purchased_on, amount_minor, is_refund, scope, visibility, created_by_member_id)
  values (hh, p, (cyc || z)::uuid, (cat || z)::uuid, ('da' || z)::uuid, (payer || z)::uuid, current_date,
    amt, amt < 0, sc::public.split_scope, vis::public.visibility, (creator || z)::uuid)
  returning id into t;
  for k, v in select * from jsonb_each_text(shares) loop
    insert into public.transaction_shares values (t, hh, (k || z)::uuid, v::bigint);
  end loop;
  return t;
end $$;

-- El ejemplo del boceto: Beto le debe 550.000 a Ana y cargó un pago de 500.000.
create function tests.seed_balances() returns void language plpgsql as $$
begin
  perform tests.tx('1a', 92000000, 'common', 'open', '{"1a":46000000,"1b":46000000}');
  perform tests.tx('1b', 20000000, 'common', 'open', '{"1a":10000000,"1b":10000000}', creator => '1b');
  perform tests.tx('1a', 15000000, 'personal', 'private', '{"1b":15000000}', creator => '1b');
  perform tests.tx('1a', 4000000, 'personal', 'private', '{"1b":4000000}', creator => '1b');
  perform tests.tx('1a', 9900000, 'common', 'open', '{"1a":4950000,"1b":4950000}', 'c1');  -- período futuro
  perform tests.tx('1e', 3000000, 'personal', 'open', '{"1c":3000000}');                   -- pagó el fondo
  insert into public.settlement_payments (household_id, from_member_id, to_member_id, amount_minor, paid_on, created_by_member_id)
  values ('10000000-0000-0000-0000-000000000000', '1b000000-0000-0000-0000-000000000000',
          '1a000000-0000-0000-0000-000000000000', 50000000, current_date, '1b000000-0000-0000-0000-000000000000');
end $$;

create function tests.confirm_payments() returns void language sql as $$
  update public.settlement_payments
     set status = 'confirmed', resolved_by_member_id = '1a000000-0000-0000-0000-000000000000', resolved_at = now()
   where household_id = '10000000-0000-0000-0000-000000000000';
$$;

grant execute on all functions in schema tests to anon, authenticated;

begin;
select plan(1);
select has_function('tests', 'as_user', array['uuid'], 'ayudas instaladas');
select * from finish();
rollback;
