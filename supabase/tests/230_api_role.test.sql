-- El rol de la función `api`: lee y escribe como quien llama, nunca saltea RLS.
begin;
select plan(11);
select tests.seed_home();

select ok((select not rolbypassrls and not rolsuper and rolcanlogin and rolinherit from pg_roles where rolname = 'hogarly_api'),
  'hogarly_api entra, hereda y no saltea RLS');
select ok(pg_has_role('hogarly_api', 'authenticated', 'usage'), 'hogarly_api lee lo mismo que authenticated');

-- Sin identidad no ve nada.
select tests.as_api(null);
select is((select count(*) from public.household_members), 0::bigint, 'sin identidad no ve ningún miembro');
select is((select count(*) from public.households), 0::bigint, 'ni ningún hogar');
update public.household_members set display_name = 'Nadie';

-- Con identidad, solo su propio perfil.
select tests.as_api('00000000-0000-0000-0000-0000000000a1');
select is((select count(*) from public.household_members), 5::bigint, 'Ana ve los miembros de su hogar');
update public.household_members set display_name = 'Anita' where id = '1a000000-0000-0000-0000-000000000000';
update public.household_members set display_name = 'Otro' where id = '1b000000-0000-0000-0000-000000000000';
update public.household_members set display_name = 'Ajena' where id = '2f000000-0000-0000-0000-000000000000';
select throws_ok($$update public.household_members set role = 'member' where id = '1a000000-0000-0000-0000-000000000000'$$,
  '42501', null, 'el rol no es una columna que pueda cambiar');
select throws_ok($$update public.household_members set display_name = '  ' where id = '1a000000-0000-0000-0000-000000000000'$$,
  '23514', null, 'la base rechaza un nombre vacío');

select tests.as_owner();
select is((select display_name from public.household_members where id = '1a000000-0000-0000-0000-000000000000'), 'Anita', 'Ana cambió su nombre');
select is((select display_name from public.household_members where id = '1b000000-0000-0000-0000-000000000000'), 'Beto', 'pero no el de otro miembro');
select is((select display_name from public.household_members where id = '2f000000-0000-0000-0000-000000000000'), 'Zoe', 'ni el de otro hogar');
select is((select count(*) from public.household_members where display_name = 'Nadie'), 0::bigint, 'sin identidad no cambió nada');

select * from finish();
rollback;
