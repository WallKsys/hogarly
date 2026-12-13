-- Análisis pregunta si el hogar es abierto antes de mostrar las cuentas entre otras personas.
begin;
select plan(3);
select tests.seed_home();

select tests.as_user('00000000-0000-0000-0000-0000000000c1');
select is(public.household_is_open(), false, 'con alguien privado no es abierto');
select tests.as_owner();
update public.household_members set visibility = 'open' where household_id = '10000000-0000-0000-0000-000000000000';
select tests.as_user('00000000-0000-0000-0000-0000000000c1');
select is(public.household_is_open(), true, 'todos abiertos y nada privado guardado');
select tests.as_anon();
select throws_ok('select public.household_is_open()', '42501', null, 'sin sesión no se pregunta');

select * from finish();
rollback;
