begin;
select plan(5);
select tests.seed_home();
select tests.seed_balances();

select tests.as_user('00000000-0000-0000-0000-0000000000b1');
select is((select owed_minor from public.my_balances() where other_member_id = '1a000000-0000-0000-0000-000000000000'), 55000000::bigint, 'Beto debe 550.000, con el pago pendiente sin descontar');
select tests.as_user('00000000-0000-0000-0000-0000000000a1');
select is((select owed_minor from public.my_balances() where other_member_id = '1b000000-0000-0000-0000-000000000000'), -55000000::bigint, 'Ana ve el mismo saldo, invertido');
select is((select owed_minor from public.my_balances('1e000000-0000-0000-0000-000000000000') where other_member_id = '1c000000-0000-0000-0000-000000000000'), -3000000::bigint, 'Ana ve el saldo del fondo a su cargo');
select tests.as_owner();
select tests.confirm_payments();
select tests.as_user('00000000-0000-0000-0000-0000000000b1');
select is((select owed_minor from public.my_balances()), 5000000::bigint, 'confirmado el pago, quedan 50.000');
select tests.as_owner();
select tests.tx('1a', -2000000, 'common', 'open', '{"1a":-1000000,"1b":-1000000}');
select tests.as_user('00000000-0000-0000-0000-0000000000b1');
select is((select owed_minor from public.my_balances()), 4000000::bigint, 'un reintegro de 20.000 baja 10.000 la parte de Beto');

select * from finish();
rollback;
