begin;
select plan(27);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'u1@example.test'),
  ('00000000-0000-0000-0000-0000000000a2', 'u2@example.test'),
  ('00000000-0000-0000-0000-0000000000a3', 'u3@example.test'),
  ('00000000-0000-0000-0000-0000000000a4', 'u4@example.test'),
  ('00000000-0000-0000-0000-0000000000a5', 'u5@example.test');

-- Hogar de prueba; cada caso cambia lo que le interesa.
create function pg_temp.crear(
  tz text default 'America/Argentina/Buenos_Aires',
  rule jsonb default '{"kind":"day_of_month","day":25}',
  basis public.split_basis default 'equal',
  mine numeric default 1,
  others jsonb default '[{"display_name":"Abuela","split_weight":0}]',
  vis public.visibility default 'private'
) returns uuid language sql as $$
  select public.create_household('Casa', 'ARS', 2::smallint, tz, rule, vis, basis, 'Ana', mine, others,
                                 array['Comida', 'Casa', 'Otros'], 'Efectivo')
$$;
create temp table h (k text, id uuid);
grant all on h to authenticated;
grant execute on all functions in schema pg_temp to authenticated, anon;

-- Sin sesión
select tests.as_anon();
select throws_ok('select pg_temp.crear()', '42501', null, 'anónimo no crea hogares');
select tests.as_user(null);
select throws_ok('select pg_temp.crear()', '28000', null, 'sin usuario no crea hogares');

-- Caso normal
select tests.as_user('00000000-0000-0000-0000-0000000000a1');
select lives_ok($$select tests.run($q$insert into h select 'u1', pg_temp.crear()$q$)$$, 'U1 crea su hogar');
select is((select count(*) from public.households where id = (select id from h where k = 'u1')), 1::bigint, 'U1 ve su hogar');
select is((select count(*) from public.household_members), 2::bigint, 'hay dos miembros');
select is((select role::text || '/' || visibility::text from public.household_members where user_id = '00000000-0000-0000-0000-0000000000a1'), 'admin/private', 'U1 es administrador con la visibilidad inicial');
select ok((select user_id is null and visibility = 'open' and guardian_member_id = (select id from public.household_members where user_id = '00000000-0000-0000-0000-0000000000a1')
             from public.household_members where display_name = 'Abuela'), 'Abuela no tiene usuario y su responsable es U1');
select is((select count(*) from public.categories), 3::bigint, 'se crearon las categorías pasadas');
select ok((select payer_member_id is null and default_split_mode = 'ask_always' and not allows_installments
             from public.payment_methods where name = 'Efectivo'), 'Efectivo pregunta el reparto, paga quien carga y no tiene cuotas');
select is((select count(*) from public.billing_cycles), 1::bigint, 'hay un período');
select ok((select (now() at time zone 'America/Argentina/Buenos_Aires')::date between starts_on and ends_on from public.billing_cycles), 'y contiene la fecha de hoy del hogar');
select throws_ok('select pg_temp.crear()', '23505', null, 'no puede crear un segundo hogar');
select is((select count(*) from public.household_members where user_id = '00000000-0000-0000-0000-0000000000a1'), 1::bigint, 'sigue con uno solo');

-- Aislamiento
select tests.as_user('00000000-0000-0000-0000-0000000000a2');
select lives_ok($$select tests.run($q$insert into h select 'u2', pg_temp.crear(basis => 'percentage', mine => 70, others => '[{"display_name":"Abuela","split_weight":30}]')$q$)$$, 'U2 crea el suyo con porcentajes 70/30');
select is((select count(*) from public.households) || '/' || (select count(*) from public.household_members) || '/' || (select count(*) from public.categories), '1/2/3', 'U2 ve solo lo suyo');
select tests.as_user('00000000-0000-0000-0000-0000000000a1');
select is((select array_agg(id) from public.households), (select array_agg(id) from h where k = 'u1'), 'U1 sigue viendo solo lo suyo');

-- Datos inválidos
select tests.as_user('00000000-0000-0000-0000-0000000000a3');
select throws_ok($$select tests.run($q$select pg_temp.crear(basis => 'percentage', mine => 70, others => '[{"display_name":"Abuela","split_weight":20}]')$q$)$$, '23514', null, '70/20 se rechaza');
select throws_ok($$select pg_temp.crear(tz => 'Marte/Olimpo')$$, '22023', null, 'zona horaria inexistente');
select throws_ok($$select pg_temp.crear(rule => '{"kind":"manual"}')$$, '23514', null, 'el período no puede ser a mano');
select throws_ok($$select pg_temp.crear(others => '{"display_name":"x"}')$$, '22023', null, 'la lista de miembros debe ser una lista');
select is((select count(*) from public.households), 0::bigint, 'nada quedó a medias');

-- La fecha es la del hogar: estas dos zonas están siempre en días distintos.
select tests.as_user('00000000-0000-0000-0000-0000000000a4');
insert into h select 'kiritimati', pg_temp.crear(tz => 'Pacific/Kiritimati',
  rule => jsonb_build_object('kind', 'day_of_month', 'day', extract(day from (now() at time zone 'Pacific/Kiritimati'))::int));
select tests.as_user('00000000-0000-0000-0000-0000000000a5');
insert into h select 'gmt12', pg_temp.crear(tz => 'Etc/GMT+12',
  rule => jsonb_build_object('kind', 'day_of_month', 'day', extract(day from (now() at time zone 'Pacific/Kiritimati'))::int));
select tests.as_owner();
select is((select starts_on from public.billing_cycles where household_id = (select id from h where k = 'kiritimati')), (now() at time zone 'Pacific/Kiritimati')::date, 'en Kiritimati el período empieza hoy');
select isnt((select starts_on from public.billing_cycles where household_id = (select id from h where k = 'gmt12')),
            (select starts_on from public.billing_cycles where household_id = (select id from h where k = 'kiritimati')), 'en la otra zona todavía es el período anterior');
select ok((select (now() at time zone 'Etc/GMT+12')::date between starts_on and ends_on from public.billing_cycles where household_id = (select id from h where k = 'gmt12')), 'y contiene su propia fecha');

-- Permisos de todas las funciones, presentes y futuras
select is_empty($$
  select p.oid::regprocedure::text from pg_proc p
   where p.pronamespace = 'public'::regnamespace
     and has_function_privilege('anon', p.oid, 'execute')
$$, 'anon no ejecuta ninguna función de public');
select set_eq($$
  select p.proname::text from pg_proc p
   where p.pronamespace = 'private'::regnamespace
     and has_function_privilege('authenticated', p.oid, 'execute')
$$, array['my_member_id', 'my_household_id', 'is_admin', 'my_represented_ids', 'my_payable_ids', 'has_share',
          'can_see_transaction', 'can_see_purchase', 'can_see_recurring', 'household_is_open', 'is_date_rule'],
  'de private, la app ejecuta solo las funciones de acceso');

select set_eq($$
  select p.proname::text from pg_proc p
   where p.pronamespace = 'public'::regnamespace
     and has_function_privilege('authenticated', p.oid, 'execute')
$$, array['my_balances', 'create_household', 'set_my_profile', 'add_unconnected_member', 'update_member',
          'set_household_split', 'deactivate_member', 'enable_fund', 'create_invitation', 'revoke_invitation',
          'preview_invitation', 'accept_invitation', 'leave_household', 'set_period_rule',
          'save_payment_method', 'save_card', 'archive_payment_method',
          'confirm_statement', 'set_statement_dates', 'prepare_statements', 'archive_card', 'current_period'],
  'de public, la app ejecuta solo estas funciones');

select * from finish();
rollback;
