-- El rol de la función `api`: lee y escribe como quien llama, nunca saltea RLS.
begin;
select plan(30);
select tests.seed_home();

select ok((select not rolbypassrls and not rolsuper and rolcanlogin and rolinherit from pg_roles where rolname = 'hogarly_api'),
  'hogarly_api entra, hereda y no saltea RLS');
select ok(pg_has_role('hogarly_api', 'authenticated', 'usage'), 'hogarly_api lee lo mismo que authenticated');
select set_eq($$select unnest(setconfig) from pg_db_role_setting where setrole = 'hogarly_api'::regrole and setdatabase = 0$$,
  array['statement_timeout=8s', 'lock_timeout=5s', 'idle_in_transaction_session_timeout=15s'],
  'hogarly_api tiene sus propios límites de tiempo (los de authenticated no se heredan)');

-- Sin identidad no ve nada.
select tests.as_api(null);
select is((select count(*) from public.household_members), 0::bigint, 'sin identidad no ve ningún miembro');
select is((select count(*) from public.households), 0::bigint, 'ni ningún hogar');
update public.household_members set display_name = 'Nadie';

-- Con identidad, su hogar: su perfil y, desde miembros y reparto (las reglas están en `api`),
-- los demás miembros de su hogar; nunca los de otro.
select tests.as_api('00000000-0000-0000-0000-0000000000a1');
select is((select count(*) from public.household_members), 5::bigint, 'Ana ve los miembros de su hogar');
update public.household_members set display_name = 'Anita' where id = '1a000000-0000-0000-0000-000000000000';
update public.household_members set display_name = 'Otro' where id = '1b000000-0000-0000-0000-000000000000';
update public.household_members set display_name = 'Ajena' where id = '2f000000-0000-0000-0000-000000000000';
select throws_ok($$update public.household_members set user_id = null where id = '1a000000-0000-0000-0000-000000000000'$$,
  '42501', null, 'el usuario no es una columna que pueda cambiar');
select throws_ok($$update public.household_members set display_name = '  ' where id = '1a000000-0000-0000-0000-000000000000'$$,
  '23514', null, 'la base rechaza un nombre vacío');

select tests.as_owner();
select is((select display_name from public.household_members where id = '1a000000-0000-0000-0000-000000000000'), 'Anita', 'Ana cambió su nombre');
select is((select display_name from public.household_members where id = '1b000000-0000-0000-0000-000000000000'), 'Otro', 'y el de otro miembro de su hogar');
select is((select display_name from public.household_members where id = '2f000000-0000-0000-0000-000000000000'), 'Zoe', 'ni el de otro hogar');
select is((select count(*) from public.household_members where display_name = 'Nadie'), 0::bigint, 'sin identidad no cambió nada');

-- Crear un hogar (createHousehold): antes de ser miembro, cada paso tiene su política angosta.
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000e1', 'nueva@example.test');
select tests.as_api('00000000-0000-0000-0000-0000000000e1');
select lives_ok($$insert into public.households (id, name, currency_code, currency_exponent, time_zone, period_rule)
  values ('e1000000-0000-0000-0000-000000000000', 'Nueva', 'ARS', 2, 'UTC', '{"kind":"day_of_month","day":1}')$$, 'sin hogar, inserta uno');
select throws_ok($$insert into public.household_members (household_id, user_id, display_name, role)
  values ('10000000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-0000000000e1', 'Intrusa', 'admin')$$,
  '42501', null, 'no entra como administradora a un hogar que ya tiene miembros');
select throws_ok($$insert into public.household_members (household_id, user_id, display_name, role)
  values ('e1000000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-0000000000c1', 'Caro', 'admin')$$,
  '42501', null, 'ni pone a otra persona en el suyo');
select lives_ok($$insert into public.household_members (household_id, user_id, display_name, role)
  values ('e1000000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-0000000000e1', 'Nueva', 'admin')$$,
  'sí su propia fila de administradora en el hogar sin miembros');
select throws_ok($$insert into public.households (id, name, currency_code, currency_exponent, time_zone, period_rule)
  values ('e2000000-0000-0000-0000-000000000000', 'Otra más', 'ARS', 2, 'UTC', '{"kind":"day_of_month","day":1}')$$,
  '42501', null, 'con hogar ya no inserta otro');

-- Un miembro común: bloquea su hogar para crear el período que falta, pero no lo administra.
select tests.as_api('00000000-0000-0000-0000-0000000000b1');
select lives_ok($$select 1 from public.households for update$$, 'un miembro común puede bloquear su hogar');
select throws_ok($$update public.households set name = 'Mía'$$, '42501', null, 'pero no cambiarlo');
select throws_ok($$insert into public.household_members (household_id, guardian_member_id, display_name)
  values ('10000000-0000-0000-0000-000000000000', '1b000000-0000-0000-0000-000000000000', 'Nene')$$, '42501', null, 'ni sumar sin conexión');
select throws_ok($$insert into public.categories (household_id, name) values ('10000000-0000-0000-0000-000000000000', 'Viajes')$$,
  '42501', null, 'ni categorías');
-- Medios: quién puede con cada uno lo decide la operación (canManage); la base cuida el hogar.
select lives_ok($$insert into public.payment_methods (household_id, name) values ('10000000-0000-0000-0000-000000000000', 'Mía')$$,
  'crea medios de su hogar');
select throws_ok($$insert into public.payment_methods (household_id, name) values ('20000000-0000-0000-0000-000000000000', 'Ajena')$$,
  '42501', null, 'no de otro hogar');
select lives_ok($$insert into public.billing_cycles (household_id, seq, starts_on, ends_on)
  values ('10000000-0000-0000-0000-000000000000', 2, current_date + 41, current_date + 70)$$, 'crea períodos de su hogar');
select throws_ok($$insert into public.billing_cycles (household_id, seq, starts_on, ends_on)
  values ('20000000-0000-0000-0000-000000000000', 0, current_date, current_date + 30)$$, '42501', null, 'no de otro hogar');

-- La administradora, sí; y la app ya no cambia el hogar directo.
select tests.as_api('00000000-0000-0000-0000-0000000000a1');
select lives_ok($$insert into public.household_members (household_id, guardian_member_id, display_name, split_weight)
  values ('10000000-0000-0000-0000-000000000000', '1a000000-0000-0000-0000-000000000000', 'Nene', 0)$$, 'la administradora suma sin conexión');
select throws_ok($$insert into public.household_members (household_id, user_id, display_name)
  values ('10000000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-0000000000e1', 'Nueva')$$,
  '42501', null, 'pero no a alguien con usuario');
select lives_ok($$update public.households set name = 'Casa 2', settlement_enabled = false$$, 'y cambia el hogar');
select tests.as_user('00000000-0000-0000-0000-0000000000a1');
select throws_ok($$update public.households set name = 'Directo'$$, '42501', null, 'la app ya no cambia el hogar directo');
select tests.as_owner();
select is((select name || '/' || settlement_enabled from public.households where id = '10000000-0000-0000-0000-000000000000'), 'Casa 2/false',
  'quedó lo de la administradora por api');

select * from finish();
rollback;
